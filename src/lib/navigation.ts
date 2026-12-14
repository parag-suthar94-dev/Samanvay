import {
  BarChart3,
  BookOpenCheck,
  Boxes,
  Briefcase,
  CalendarCheck2,
  CalendarHeart,
  FileText,
  FolderLock,
  IndianRupee,
  Laptop,
  Landmark,
  LayoutDashboard,
  LogOut as ExitIcon,
  Receipt,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavSubItem {
  id: string;
  label: string;
  href: string;
}

export interface NavSection {
  id: string;
  label: string;
  basePath: string;
  icon: LucideIcon;
  subItems?: NavSubItem[];
}

export const SIDEBAR_NAVIGATION: NavSection[] = [
  {
    id: "main-dashboard",
    label: "Dashboard",
    basePath: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    id: "stock",
    label: "Stock",
    basePath: "/stock",
    icon: Boxes,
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
    icon: Receipt,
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
    icon: Users,
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/employees?tab=dashboard" },
      { id: "employees", label: "Employees", href: "/employees?tab=employees" },
      {
        id: "org-chart",
        label: "Organization Chart",
        href: "/employees?tab=org-chart",
      },
      { id: "requests", label: "Requests", href: "/employees?tab=requests" },
      {
        id: "work-schedules",
        label: "Work Schedules",
        href: "/employees?tab=work-schedules",
      },
      {
        id: "policies-discipline",
        label: "Policies & Discipline",
        href: "/employees?tab=policies-discipline",
      },
      {
        id: "configuration",
        label: "Configuration",
        href: "/employees?tab=configuration",
      },
    ],
  },
  {
    id: "attendance",
    label: "Attendance & Leave",
    basePath: "/attendance",
    icon: CalendarCheck2,
    subItems: [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "/attendance?tab=dashboard",
      },
      {
        id: "attendances",
        label: "Attendances",
        href: "/attendance?tab=attendances",
      },
      {
        id: "my-attendances",
        label: "My Attendances",
        href: "/attendance?tab=my-attendances",
      },
      {
        id: "my-leave-requests",
        label: "My Leave requests",
        href: "/attendance?tab=my-leave-requests",
      },
      {
        id: "comp-off",
        label: "Compensatory Leave Requests",
        href: "/attendance?tab=comp-off",
      },
      {
        id: "leave-requests",
        label: "Leave Requests",
        href: "/attendance?tab=leave-requests",
      },
      {
        id: "late-early",
        label: "Late Arrival & Early Departure",
        href: "/attendance?tab=late-early",
      },
      {
        id: "monthly-summary",
        label: "Monthly Attendance Summary",
        href: "/attendance?tab=monthly-summary",
      },
      {
        id: "time-policies",
        label: "Time Policies",
        href: "/attendance?tab=time-policies",
      },
      {
        id: "configuration",
        label: "Configuration",
        href: "/attendance?tab=configuration",
      },
    ],
  },
  {
    id: "payroll",
    label: "Payroll",
    basePath: "/payroll",
    icon: IndianRupee,
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/payroll?tab=dashboard" },
      {
        id: "revisions",
        label: "Increments & Revisions",
        href: "/payroll?tab=revisions",
      },
      {
        id: "loans-advances",
        label: "Loans & Salary Advances",
        href: "/payroll?tab=loans-advances",
      },
      {
        id: "reimbursements",
        label: "Encashments & Reimbursements",
        href: "/payroll?tab=reimbursements",
      },
      { id: "contracts", label: "Contracts", href: "/payroll?tab=contracts" },
      { id: "rent", label: "Rent", href: "/payroll?tab=rent" },
      {
        id: "configuration",
        label: "Configuration",
        href: "/payroll?tab=configuration",
      },
    ],
  },
  {
    id: "salary-slip",
    label: "Salary Slip",
    basePath: "/salary-slips",
    icon: FileText,
    subItems: [
      {
        id: "payslips",
        label: "Payslips",
        href: "/salary-slips?tab=payslips",
      },
      {
        id: "configuration",
        label: "Configuration",
        href: "/salary-slips?tab=configuration",
      },
    ],
  },
  {
    id: "documents",
    label: "Documents & NDA",
    basePath: "/documents",
    icon: FolderLock,
    subItems: [
      {
        id: "my-docs",
        label: "My Documents & NDA",
        href: "/documents?tab=my-docs",
      },
      {
        id: "tds-certificates",
        label: "TDS Certificates",
        href: "/documents?tab=tds-certificates",
      },
      {
        id: "document-studio",
        label: "Document & Letterhead Studio",
        href: "/documents?tab=document-studio",
      },
      {
        id: "vault",
        label: "Company Document Vault",
        href: "/documents?tab=vault",
      },
      {
        id: "access",
        label: "Access Control",
        href: "/documents?tab=access",
      },
      {
        id: "configuration",
        label: "Configuration",
        href: "/documents?tab=configuration",
      },
    ],
  },
  {
    id: "org-policies",
    label: "Organization Policies",
    basePath: "/policies",
    icon: BookOpenCheck,
  },
  {
    id: "holidays",
    label: "Holiday & Leave Policy",
    basePath: "/holidays",
    icon: CalendarHeart,
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/holidays?tab=dashboard" },
      {
        id: "allocation-requests",
        label: "Leave Allocation Requests",
        href: "/holidays?tab=allocation-requests",
      },
      {
        id: "leave-balances",
        label: "Leave Balances",
        href: "/holidays?tab=leave-balances",
      },
      {
        id: "restricted-periods",
        label: "Restricted Leave Periods",
        href: "/holidays?tab=restricted-periods",
      },
      {
        id: "public-holidays",
        label: "Public Holidays",
        href: "/holidays?tab=public-holidays",
      },
      {
        id: "celebrations-calendar",
        label: "Company Calendar",
        href: "/holidays?tab=celebrations-calendar",
      },
      {
        id: "configuration",
        label: "Configuration",
        href: "/holidays?tab=configuration",
      },
    ],
  },
  {
    id: "tax",
    label: "Tax Configuration",
    basePath: "/tax-configuration",
    icon: Landmark,
    subItems: [
      {
        id: "income-tax",
        label: "Income Tax",
        href: "/tax-configuration?tab=income-tax",
      },
      { id: "tds", label: "TDS", href: "/tax-configuration?tab=tds" },
      {
        id: "configuration",
        label: "Configuration",
        href: "/tax-configuration?tab=configuration",
      },
    ],
  },
  {
    id: "recruitment",
    label: "Recruitment",
    basePath: "/recruitment",
    icon: Briefcase,
    subItems: [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "/recruitment?tab=dashboard",
      },
      {
        id: "pipeline",
        label: "Recruitment Pipeline",
        href: "/recruitment?tab=pipeline",
      },
      {
        id: "open-recruitments",
        label: "Open Recruitments",
        href: "/recruitment?tab=open-recruitments",
      },
      {
        id: "candidates",
        label: "Candidates",
        href: "/recruitment?tab=candidates",
      },
      {
        id: "interviews",
        label: "Interviews",
        href: "/recruitment?tab=interviews",
      },
      {
        id: "job-openings",
        label: "Job Openings",
        href: "/recruitment?tab=job-openings",
      },
      {
        id: "survey",
        label: "Recruitment Survey",
        href: "/recruitment?tab=survey",
      },
      {
        id: "talent-pool",
        label: "Talent Pool",
        href: "/recruitment?tab=talent-pool",
      },
      {
        id: "configuration",
        label: "Configuration",
        href: "/recruitment?tab=configuration",
      },
    ],
  },
  {
    id: "onboarding",
    label: "Onboarding",
    basePath: "/onboarding",
    icon: UserCheck,
    subItems: [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "/onboarding?tab=dashboard",
      },
      {
        id: "candidates",
        label: "Candidates",
        href: "/onboarding?tab=candidates",
      },
      {
        id: "tasks",
        label: "Onboarding Tasks",
        href: "/onboarding?tab=tasks",
      },
      {
        id: "documents",
        label: "Documents Checklist",
        href: "/onboarding?tab=documents",
      },
    ],
  },
  {
    id: "offboarding",
    label: "Offboarding",
    basePath: "/offboarding",
    icon: ExitIcon,
    subItems: [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "/offboarding?tab=dashboard",
      },
      {
        id: "exit-process",
        label: "Exit Process",
        href: "/offboarding?tab=exit-process",
      },
      {
        id: "documents",
        label: "Documents & Clearance",
        href: "/offboarding?tab=documents",
      },
    ],
  },
  {
    id: "assets",
    label: "Assets",
    basePath: "/assets",
    icon: Laptop,
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/assets?tab=dashboard" },
      { id: "assets", label: "Assets", href: "/assets?tab=assets" },
      {
        id: "batches",
        label: "Asset Batches",
        href: "/assets?tab=batches",
      },
      {
        id: "requests-allocation",
        label: "Requests & Allocation",
        href: "/assets?tab=requests-allocation",
      },
      {
        id: "history",
        label: "Asset History",
        href: "/assets?tab=history",
      },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    basePath: "/reports",
    icon: BarChart3,
    subItems: [
      {
        id: "standard",
        label: "Standard Reports",
        href: "/reports?tab=standard",
      },
      { id: "explorer", label: "Explorer", href: "/reports?tab=explorer" },
    ],
  },
];
