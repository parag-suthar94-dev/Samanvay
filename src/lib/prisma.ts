import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { getDefaultRolePermissions } from "@/lib/rbac";

const PRISMA_SCHEMA_REV = "2026-11-19-cloud-demo-v12";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchemaRev: string | undefined;
  bootstrapped: boolean | undefined;
};

if (
  globalForPrisma.prisma &&
  globalForPrisma.prismaSchemaRev !== PRISMA_SCHEMA_REV
) {
  globalForPrisma.prisma.$disconnect().catch(() => {});
  globalForPrisma.prisma = undefined;
  globalForPrisma.bootstrapped = undefined;
}

const TMP_CLOUD_SQLITE_PATH = "/tmp/samanvay-cloud-demo.db";

function ensureWritableTmpSqliteSeed(): boolean {
  try {
    if (
      fs.existsSync(TMP_CLOUD_SQLITE_PATH) &&
      fs.statSync(TMP_CLOUD_SQLITE_PATH).size > 4096
    ) {
      return true;
    }
    const bundledPath = path.join(
      process.cwd(),
      "prisma",
      "cloud-demo.sqlite"
    );
    if (fs.existsSync(bundledPath)) {
      fs.copyFileSync(bundledPath, TMP_CLOUD_SQLITE_PATH);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function resolveRuntimeDatabaseUrl(): string | undefined {
  const configured =
    process.env.HYPERDRIVE_URL ||
    process.env.DATABASE_URL_POOLED ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL;

  if (configured) {
    if (configured === `file:${TMP_CLOUD_SQLITE_PATH}`) {
      ensureWritableTmpSqliteSeed();
    }
    const isReadOnlyServerless = Boolean(
      process.env.VERCEL ||
        process.env.AWS_LAMBDA_FUNCTION_NAME ||
        process.env.NETLIFY
    );
    if (!isReadOnlyServerless || !configured.startsWith("file:./")) {
      return configured;
    }
  }

  if (ensureWritableTmpSqliteSeed()) {
    return `file:${TMP_CLOUD_SQLITE_PATH}`;
  }

  return configured;
}

const runtimeDatabaseUrl = resolveRuntimeDatabaseUrl();
if (!process.env.DATABASE_URL && runtimeDatabaseUrl) {
  process.env.DATABASE_URL = runtimeDatabaseUrl;
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(runtimeDatabaseUrl
      ? { datasources: { db: { url: runtimeDatabaseUrl } } }
      : {}),
    log: ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaSchemaRev = PRISMA_SCHEMA_REV;
}

const DEFAULT_CATEGORIES = [
  { name: "Pantry Stock", slug: "pantry-stock", color: "amber", isSystem: true, sortOrder: 1 },
  { name: "Stationery Stock", slug: "stationery-stock", color: "blue", isSystem: true, sortOrder: 2 },
  { name: "Housekeeping Stock", slug: "housekeeping-stock", color: "emerald", isSystem: true, sortOrder: 3 },
  { name: "Printing Stock", slug: "printing-stock", color: "violet", isSystem: true, sortOrder: 4 },
];

export async function ensureBootstrapped() {
  if (globalForPrisma.bootstrapped) return;
  try {
    // Auto-restore full demo snapshot on a fresh empty cloud Postgres/SQLite DB
    if (typeof window === "undefined") {
      const { restoreDatabaseSnapshotIfEmpty } = await import(
        "@/lib/demo-snapshot"
      );
      await restoreDatabaseSnapshotIfEmpty(prisma).catch((err) => {
        console.warn("Snapshot auto-restore skipped:", err);
      });
    }

    // 1. Default Admin & Manager accounts
    const adminExists = await prisma.user.findUnique({
      where: { email: "admin@office.com" },
    });
    if (!adminExists) {
      const hash = await bcrypt.hash("admin123", 10);
      await prisma.user.create({
        data: {
          name: "Office Admin",
          email: "admin@office.com",
          passwordHash: hash,
          role: "ADMIN",
          status: "ACTIVE",
        },
      });
    }

    const managerExists = await prisma.user.findUnique({
      where: { email: "manager@office.com" },
    });
    if (!managerExists) {
      const hash = await bcrypt.hash("manager123", 10);
      await prisma.user.create({
        data: {
          name: "HR & Operations Manager",
          email: "manager@office.com",
          passwordHash: hash,
          role: "MANAGER",
          status: "ACTIVE",
        },
      });
    }

    // Seed default Employee & DOB/JoinDate for Birthday/Anniversary showcase
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");

    let firstEmp = await prisma.employee.findFirst({
      where: { isActive: true },
      orderBy: { empCode: "asc" },
    });
    if (!firstEmp) {
      firstEmp = await prisma.employee.create({
        data: {
          empCode: "EMP001",
          firstName: "Aarav",
          lastName: "Sharma",
          name: "Aarav Sharma",
          email: "employee@office.com",
          workEmail: "employee@office.com",
          phone: "+91 98765 43210",
          gender: "Male",
          dob: `1996-${mm}-${dd}`,
          department: "Engineering",
          designation: "Senior Software Engineer",
          joinDate: `${now.getFullYear() - 2}-${mm}-${dd}`,
          monthlySalary: 65000,
          basicSalary: 32500,
          hraSalary: 19500,
          specialAllowance: 13000,
          pfDeduction: 1800,
          ptDeduction: 200,
        },
      });
    } else if (!firstEmp.dob) {
      await prisma.employee.update({
        where: { id: firstEmp.id },
        data: { dob: `1996-${mm}-${dd}` },
      });
    }

    const empUserExists = await prisma.user.findUnique({
      where: { email: "employee@office.com" },
    });
    if (!empUserExists) {
      const empAlreadyLinked = await prisma.user.findUnique({
        where: { employeeId: firstEmp.id },
      });
      const empHash = await bcrypt.hash("emp123", 10);
      await prisma.user.create({
        data: {
          name: firstEmp.name,
          email: "employee@office.com",
          passwordHash: empHash,
          role: "EMPLOYEE",
          status: "ACTIVE",
          employeeId: empAlreadyLinked ? null : firstEmp.id,
        },
      });
    }

    // 2. Seed System & Accounts Role Permissions (ADMIN, MANAGER, EMPLOYEE, ACCOUNTANT)
    for (const roleCode of ["ADMIN", "MANAGER", "EMPLOYEE", "ACCOUNTANT"]) {
      const def = getDefaultRolePermissions(roleCode);
      await prisma.rolePermission.upsert({
        where: { roleName: roleCode },
        update: {},
        create: {
          roleName: roleCode,
          label: def.label,
          description: def.description,
          isSystem: def.isSystem,
          isContractBased: roleCode === "ACCOUNTANT" ? false : false,
          moduleAccessJson: JSON.stringify(def.moduleAccess),
          profileAccessJson: JSON.stringify(def.profileAccess),
          documentAccessJson: JSON.stringify(def.documentAccess),
          policyAccess: def.policyAccess,
        },
      });
    }

    const accountantExists = await prisma.user.findUnique({
      where: { email: "account@office.com" },
    });
    if (!accountantExists) {
      const accHash = await bcrypt.hash("account123", 10);
      await prisma.user.create({
        data: {
          name: "Accounts & External Billing",
          email: "account@office.com",
          passwordHash: accHash,
          role: "ACCOUNTANT",
          status: "ACTIVE",
        },
      });
    }

    // 3. Stock Categories
    for (const cat of DEFAULT_CATEGORIES) {
      await prisma.stockCategory.upsert({
        where: { slug: cat.slug },
        update: {},
        create: cat,
      });
    }

    // 4. Organization & Attendance Policy
    const orgCount = await prisma.attendancePolicy.count();
    if (orgCount === 0) {
      await prisma.attendancePolicy.create({
        data: {
          id: "default",
          isDefault: true,
          isActive: true,
          brandName: "Samanvay",
          companyName: "Samanvay Unified Operations",
          companyAddress: "2nd Floor, Corporate Tech Park, Mumbai - 400001",
          companyEmail: "hr@samanvay.in",
          companyPhone: "+91 22 4000 8800",
          companyWebsite: "https://samanvay.in",
          companyTaxId: "GSTIN: 27AABCO1234F1Z5 • TAN: MUMO12345B",
          workingDays: "1,2,3,4,5,6",
          weeklyWorkingHours: 48,
          salaryDivisorMode: "WORKING_DAYS",
        },
      });
    } else {
      const defaultOrgCount = await prisma.attendancePolicy.count({
        where: { isDefault: true, isActive: true },
      });
      if (defaultOrgCount === 0) {
        const defaultRow = await prisma.attendancePolicy.findUnique({
          where: { id: "default" },
        });
        const firstActive =
          defaultRow ||
          (await prisma.attendancePolicy.findFirst({
            where: { isActive: true },
            orderBy: { createdAt: "asc" },
          }));
        if (firstActive) {
          await prisma.attendancePolicy.update({
            where: { id: firstActive.id },
            data: { isDefault: true },
          });
        }
      }
    }

    // 5. Public Holidays
    const holidayCount = await prisma.holiday.count();
    if (holidayCount === 0) {
      const year = new Date().getFullYear();
      const defaultHolidays = [
        { date: `${year}-01-26`, name: "Republic Day", type: "PUBLIC", icon: "republic-day", notes: "National Holiday" },
        { date: `${year}-03-14`, name: "Holi Festival", type: "FESTIVAL", icon: "holi", notes: "Festival of Colors" },
        { date: `${year}-08-15`, name: "Independence Day", type: "PUBLIC", icon: "independence-day", notes: "National Holiday" },
        { date: `${year}-10-02`, name: "Gandhi Jayanti", type: "PUBLIC", icon: "gandhi-jayanti", notes: "National Holiday" },
        { date: `${year}-11-08`, name: "Diwali / Deepavali", type: "FESTIVAL", icon: "diwali", notes: "Festival of Lights" },
        { date: `${year}-12-25`, name: "Christmas Day", type: "PUBLIC", icon: "christmas", notes: "Public Holiday" },
      ];
      for (const h of defaultHolidays) {
        await prisma.holiday.upsert({
          where: { date: h.date },
          update: {},
          create: h,
        });
      }
    }

    // Hydrate persisted custom/edited festive icons and non-destructively upgrade
    // previously generic Diwali/New-Year/Sankranti holiday rows to new specific festival icons
    const [{ loadCustomHolidayIconsFromDb }, { inferHolidayIconFromName }] =
      await Promise.all([
        import("@/lib/holiday-icons-server"),
        import("@/lib/holiday-icons"),
      ]);
    await loadCustomHolidayIconsFromDb();

    const upgradableSpecificIcons = new Set([
      "dhanteras",
      "kali-chaudas",
      "padatar-divas",
      "gujarati-new-year",
      "vasi-uttarayan",
      "labh-pancham",
      "holika-dahan",
      "dev-diwali",
      "bhai-dooj",
      "akshaya-tritiya",
      "guru-purnima",
      "sharad-purnima",
    ]);
    const genericOverwritableIcons = new Set([
      "",
      "diwali",
      "new-year",
      "makar-sankranti",
      "holi",
      "govardhan-bhaidooj",
      "public-holiday",
    ]);
    const existingHolidays = await prisma.holiday.findMany({
      select: { id: true, name: true, type: true, icon: true },
    });
    for (const h of existingHolidays) {
      const currentIcon = (h.icon || "").trim().toLowerCase();
      if (!genericOverwritableIcons.has(currentIcon)) continue;
      const inferred = inferHolidayIconFromName(h.name, h.type);
      if (inferred !== currentIcon && upgradableSpecificIcons.has(inferred)) {
        await prisma.holiday.update({
          where: { id: h.id },
          data: { icon: inferred },
        });
      }
    }

    // Automatically carry over previous year's holidays starting on January 1st
    const { ensureAutoYearlyHolidays } = await import("@/lib/holiday-rollover");
    await ensureAutoYearlyHolidays();

    // 6. Default Announcements
    const annCount = await prisma.announcement.count();
    if (annCount === 0) {
      await prisma.announcement.createMany({
        data: [
          {
            title: "Annual Tax & Investment Proof Submission Open",
            message:
              "All team members can upload their NDA, KYC & Tax Proofs under Documents & NDA. Quarterly TDS Certificates are also available in your vault.",
            priority: "IMPORTANT",
            isActive: true,
            createdBy: "HR & Administration",
          },
          {
            title: "Updated Organization Leave & Work-Schedule Policies",
            message:
              "Review our latest Organization Policies handbook and acknowledge compliance from the Organization Policies tab.",
            priority: "INFO",
            isActive: true,
            createdBy: "Office Admin",
          },
        ],
      });
    }

    // 7. Default Organization Policies
    const polCount = await prisma.organizationPolicy.count();
    if (polCount === 0) {
      await prisma.organizationPolicy.createMany({
        data: [
          {
            title: "Leave, Attendance & Sandwich Rule Policy",
            category: "Leave & Attendance Policy",
            version: "v2.1",
            effectiveDate: `${now.getFullYear()}-01-01`,
            summary:
              "Guidelines on working hours, yearly free leave quotas, leave approvals, and LOP calculations.",
            content:
              "1. Working Hours: Standard shift hours apply per assigned shift schedule.\n2. Yearly Free Leave Quota: Each employee receives an annual free leave quota as specified in their contract.\n3. Prior Approval: All planned leaves must be submitted in advance and approved by Admin or Manager.\n4. Attendance Regularization: Any self-submitted attendance or profile updates require Admin/Manager approval before taking effect.",
            isPublished: true,
            updatedBy: "Office Admin",
          },
          {
            title: "Code of Conduct, Confidentiality & NDA Policy",
            category: "IT & Data Security",
            version: "v1.4",
            effectiveDate: `${now.getFullYear()}-01-01`,
            summary:
              "Mandatory non-disclosure, intellectual property protection, and workplace conduct standards.",
            content:
              "1. Confidentiality: All proprietary software, client records, payroll data, and internal stock records are strictly confidential.\n2. NDA Execution: Every employee must upload their signed Non-Disclosure Agreement (NDA) in the Documents & NDA Vault.\n3. Company Assets: Issued laptops, ID cards, and equipment must be used responsibly and returned during offboarding clearance.",
            isPublished: true,
            updatedBy: "Office Admin",
          },
          {
            title: "Reimbursement, Salary Advance & Payroll Disbursement Policy",
            category: "HR Handbook",
            version: "v1.2",
            effectiveDate: `${now.getFullYear()}-04-01`,
            summary:
              "Monthly salary cycle, TDS Form 16 issuance, and expense claim rules.",
            content:
              "1. Payroll Cycle: Monthly salaries are processed at month-end and Salary Slips are published online.\n2. Reimbursements: Submit valid GST invoices for approved business expenses.\n3. TDS Certificates: Form 16 / TDS Certificates are uploaded by Finance to each employee's Documents & NDA vault.",
            isPublished: true,
            updatedBy: "Office Admin",
          },
        ],
      });
    }

    // 8. Default Multi-Brand Invoice Templates
    const invTplCount = await prisma.invoiceTemplate.count();
    if (invTplCount === 0) {
      await prisma.invoiceTemplate.createMany({
        data: [
          {
            name: "Corporate Tax Invoice (Primary Brand)",
            description: "Standard GST / CIN compliant corporate tax invoice template with classic indigo header.",
            isDefault: true,
            companyName: "Samanvay Unified Operations",
            companyTagline: "Enterprise Technology & Operations Solutions",
            companyAddress: "2nd Floor, Corporate Tech Park, Mumbai, Maharashtra - 400001",
            companyEmail: "billing@samanvay.in",
            companyPhone: "+91 22 4000 8800",
            companyWebsite: "https://samanvay.in",
            gstin: "27AABCO1234F1Z5",
            cin: "U72900MH2020PTC123456",
            pan: "AABCO1234F",
            bankName: "HDFC Bank",
            bankAccountNo: "50200012345678",
            bankIfsc: "HDFC0000240",
            bankBranch: "BKC Mumbai Branch",
            upiId: "samanvay@hdfcbank",
            signatoryName: "Authorized Signatory",
            signatoryDesignation: "Finance & Accounts",
            invoicePrefix: "OP/INV/2026/",
            defaultCurrency: "INR",
            defaultTerms:
              "1. Payment is due within 15 days of invoice date.\n2. Please quote Invoice No. on NEFT/RTGS/UPI transfers.\n3. Subject to Mumbai Jurisdiction.",
            defaultNotes: "Thank you for your business!",
            styleConfigJson: JSON.stringify({
              layoutPreset: "CLASSIC_CORPORATE",
              documentHeading: "TAX INVOICE",
              primaryColor: "#1e3a8a",
              accentColor: "#0ea5e9",
              tableHeaderBg: "#1e3a8a",
              tableHeaderTextColor: "#ffffff",
            }),
          },
          {
            name: "Consulting & Retainer Brand (Modern Studio)",
            description: "Alternate brand template with independent identity, slate-emerald accent banner & consulting layout.",
            isDefault: false,
            companyName: "Samanvay Consulting & Digital LLP",
            companyTagline: "Advisory • Product Engineering • Managed Retainers",
            companyAddress: "Suite 904, Titanium Business Centre, Ahmedabad, Gujarat - 380054",
            companyEmail: "accounts@samanvay-consulting.in",
            companyPhone: "+91 79 4800 9911",
            companyWebsite: "https://consulting.samanvay.in",
            gstin: "24AAKFO8877D1Z2",
            cin: "AAK-8877",
            pan: "AAKFO8877D",
            bankName: "ICICI Bank",
            bankAccountNo: "002405009911",
            bankIfsc: "ICIC0000024",
            bankBranch: "Prahladnagar Ahmedabad",
            upiId: "consulting@icici",
            signatoryName: "Designated Partner",
            signatoryDesignation: "Samanvay Consulting LLP",
            invoicePrefix: "OPC/26-27/",
            defaultCurrency: "INR",
            defaultTerms:
              "1. Retainer fees payable within 7 working days.\n2. Applicable GST and TDS (Sec 194J) must match TAN records.",
            defaultNotes: "We appreciate your continued partnership.",
            styleConfigJson: JSON.stringify({
              layoutPreset: "MODERN_STRIPE",
              documentHeading: "CONSULTANCY INVOICE",
              primaryColor: "#0f766e",
              accentColor: "#10b981",
              tableHeaderBg: "#0f172a",
              tableHeaderTextColor: "#ffffff",
            }),
          },
        ],
      });
    }

    globalForPrisma.bootstrapped = true;
  } catch (err) {
    console.error("Bootstrap warning:", err);
  }
}
