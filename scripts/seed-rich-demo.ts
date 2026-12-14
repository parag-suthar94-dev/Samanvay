import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_BRAND_NAME_COLOR,
  DEFAULT_COMPANY_NAME_COLOR,
  DEFAULT_TAGLINE_COLOR,
  parsePayslipConfig,
} from "../src/lib/payslip-config";
import { parsePortalThemeConfig } from "../src/lib/portal-theme";
import {
  buildStandaloneDocumentHtmlDataUrl,
  parseLetterheadConfig,
} from "../src/lib/document-studio";

const prisma = new PrismaClient();

function makeReceiptSvgDataUrl(heading: string, subheading: string, amountLabel: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <rect width="640" height="360" rx="16" fill="#F8FAFC"/>
  <rect x="0" y="0" width="640" height="68" rx="16" fill="#181240"/>
  <rect x="0" y="52" width="640" height="16" fill="#181240"/>
  <text x="28" y="42" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="20" font-weight="bold">SAMANVAY • VERIFIED RECORD</text>
  <text x="28" y="114" fill="#181240" font-family="Arial,sans-serif" font-size="22" font-weight="bold">${heading}</text>
  <text x="28" y="148" fill="#475569" font-family="Arial,sans-serif" font-size="15">${subheading}</text>
  <rect x="28" y="180" width="584" height="120" rx="12" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="48" y="226" fill="#64748B" font-family="Arial,sans-serif" font-size="13" font-weight="bold">TOTAL VERIFIED VALUE</text>
  <text x="48" y="268" fill="#1CA39E" font-family="Arial,sans-serif" font-size="30" font-weight="bold">${amountLabel}</text>
  <text x="420" y="256" fill="#16A34A" font-family="Arial,sans-serif" font-size="14" font-weight="bold">STATUS: VERIFIED</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

async function main() {
  console.log("Seeding rich demo dataset across Samanvay models...");

  // 1. Clean up any old "Test" loan / duplicate NDA vault records
  const testLoans = await prisma.employeeLoan.findMany({
    where: { OR: [{ title: "Test" }, { title: "test" }] },
  });
  for (const loan of testLoans) {
    await prisma.employeeLoan.update({
      where: { id: loan.id },
      data: {
        title: "Laptop & Home-Office Upgrade Loan",
        purposeNotes:
          "Workstation laptop upgrade & ergonomic desk setup for operations team lead.",
      },
    });
  }

  const testLoanDocs = await prisma.employeeDocument.findMany({
    where: { title: { contains: "Test" } },
  });
  for (const d of testLoanDocs) {
    await prisma.employeeDocument.update({
      where: { id: d.id },
      data: {
        title: d.title.replace(/Test/gi, "Laptop & Home-Office Upgrade Loan"),
      },
    });
  }

  // Deduplicate identical NDA agreements for the same employee if present
  const ndaDocs = await prisma.employeeDocument.findMany({
    where: { category: "NDA_AGREEMENT" },
    orderBy: { createdAt: "desc" },
  });
  const seenNdaKeys = new Set<string>();
  for (const doc of ndaDocs) {
    const key = `${doc.employeeId}::${doc.title}`;
    if (seenNdaKeys.has(key)) {
      await prisma.employeeDocument.delete({ where: { id: doc.id } });
    } else {
      seenNdaKeys.add(key);
    }
  }

  // 2. Enrich existing EMP-101..EMP-106 and Engineering/Design staff under Samanvay default organization
  const defaultOrgUpdates: Array<{
    empCode: string;
    firstName: string;
    lastName: string;
    gender: string;
    dob: string;
    joinDate: string;
    phone: string;
    city: string;
    state: string;
    basic: number;
    hra: number;
    allowance: number;
    salary: number;
  }> = [
    {
      empCode: "EMP-101",
      firstName: "Aarav",
      lastName: "Mehta",
      gender: "Male",
      dob: "1996-11-12",
      joinDate: "2023-03-15",
      phone: "+91 98201 44101",
      city: "Mumbai",
      state: "Maharashtra",
      basic: 26000,
      hra: 15600,
      allowance: 10400,
      salary: 52000,
    },
    {
      empCode: "EMP-102",
      firstName: "Priya",
      lastName: "Nair",
      gender: "Female",
      dob: "1994-11-23",
      joinDate: "2022-06-01",
      phone: "+91 98201 44102",
      city: "Mumbai",
      state: "Maharashtra",
      basic: 24000,
      hra: 14400,
      allowance: 9600,
      salary: 48000,
    },
    {
      empCode: "EMP-103",
      firstName: "Rohan",
      lastName: "Verma",
      gender: "Male",
      dob: "1995-08-19",
      joinDate: "2024-01-10",
      phone: "+91 98201 44103",
      city: "Pune",
      state: "Maharashtra",
      basic: 21000,
      hra: 12600,
      allowance: 8400,
      salary: 42000,
    },
    {
      empCode: "EMP-104",
      firstName: "Sneha",
      lastName: "Kulkarni",
      gender: "Female",
      dob: "1997-04-08",
      joinDate: "2023-11-20",
      phone: "+91 98201 44104",
      city: "Thane",
      state: "Maharashtra",
      basic: 19500,
      hra: 11700,
      allowance: 7800,
      salary: 39000,
    },
    {
      empCode: "EMP-105",
      firstName: "Vikram",
      lastName: "Singh",
      gender: "Male",
      dob: "1992-02-14",
      joinDate: "2024-02-20",
      phone: "+91 98201 44105",
      city: "Navi Mumbai",
      state: "Maharashtra",
      basic: 17500,
      hra: 10500,
      allowance: 7000,
      salary: 35000,
    },
    {
      empCode: "EMP-106",
      firstName: "Ananya",
      lastName: "Das",
      gender: "Female",
      dob: "1998-11-28",
      joinDate: "2024-05-05",
      phone: "+91 98201 44106",
      city: "Mumbai",
      state: "Maharashtra",
      basic: 22500,
      hra: 13500,
      allowance: 9000,
      salary: 45000,
    },
  ];

  for (const item of defaultOrgUpdates) {
    await prisma.employee.updateMany({
      where: { empCode: item.empCode },
      data: {
        firstName: item.firstName,
        lastName: item.lastName,
        gender: item.gender,
        dob: item.dob,
        joinDate: item.joinDate,
        phone: item.phone,
        city: item.city,
        state: item.state,
        country: "India",
        organizationId: "default",
        company: "Samanvay Unified Operations",
        workLocation: "Mumbai Corporate HQ",
        workEmail: `${item.firstName.toLowerCase()}@samanvay.in`,
        monthlySalary: item.salary,
        basicSalary: item.basic,
        hraSalary: item.hra,
        specialAllowance: item.allowance,
      },
    });
  }

  const additionalStaff = [
    {
      empCode: "EMP-201",
      firstName: "Kabir",
      lastName: "Deshmukh",
      name: "Kabir Deshmukh",
      email: "kabir@samanvay.in",
      workEmail: "kabir@samanvay.in",
      phone: "+91 98980 77201",
      gender: "Male",
      dob: "1993-11-25",
      joinDate: "2023-07-01",
      department: "Engineering",
      designation: "Lead Product Architect",
      organizationId: "default",
      company: "Samanvay Unified Operations",
      workLocation: "Ahmedabad Tech Studio",
      city: "Ahmedabad",
      state: "Gujarat",
      country: "India",
      monthlySalary: 85000,
      basicSalary: 42500,
      hraSalary: 25500,
      specialAllowance: 17000,
      pfDeduction: 1800,
      ptDeduction: 200,
      tdsDeduction: 3500,
      bankName: "HDFC Bank",
      bankAccountNo: "501007720199",
      ifscCode: "HDFC0000104",
      panNumber: "DKBPD1920K",
    },
    {
      empCode: "EMP-202",
      firstName: "Meera",
      lastName: "Joshi",
      name: "Meera Joshi",
      email: "meera@samanvay.in",
      workEmail: "meera@samanvay.in",
      phone: "+91 98980 77202",
      gender: "Female",
      dob: "1997-09-14",
      joinDate: "2024-11-15",
      department: "Product Design",
      designation: "Senior UI/UX Designer",
      organizationId: "default",
      company: "Samanvay Unified Operations",
      workLocation: "Ahmedabad Tech Studio",
      city: "Ahmedabad",
      state: "Gujarat",
      country: "India",
      monthlySalary: 68000,
      basicSalary: 34000,
      hraSalary: 20400,
      specialAllowance: 13600,
      pfDeduction: 1800,
      ptDeduction: 200,
      tdsDeduction: 1800,
      bankName: "ICICI Bank",
      bankAccountNo: "002401887202",
      ifscCode: "ICIC0000024",
      panNumber: "MJRPK4412M",
    },
  ];

  for (const s of additionalStaff) {
    await prisma.employee.upsert({
      where: { empCode: s.empCode },
      update: {
        organizationId: s.organizationId,
        company: s.company,
        email: s.email,
        workEmail: s.workEmail,
        dob: s.dob,
        joinDate: s.joinDate,
      },
      create: s,
    });
  }

  // 3. Seed Marked Days (Company Founding Day & Milestones)
  if ((await prisma.markedDay.count()) === 0) {
    await prisma.markedDay.createMany({
      data: [
        {
          organizationId: "default",
          date: "2020-11-21",
          monthDay: "11-21",
          originYear: 2020,
          title: "Samanvay Founding Day",
          category: "COMPANY_FOUNDING",
          personOrSubLabel: "Company Birthday & Incorporation",
          icon: "company-founding",
          notes: "Annual celebration marking the founding of Samanvay Unified Operations.",
          isRecurringYearly: true,
          createdBy: "Office Admin",
        },
        {
          organizationId: "default",
          date: "2022-11-18",
          monthDay: "11-18",
          originYear: 2022,
          title: "Mumbai Corporate HQ Inauguration",
          category: "ANNIVERSARY",
          personOrSubLabel: "BKC Corporate Office Milestone",
          icon: "work-anniversary",
          notes: "BKC Mumbai Headquarters opening anniversary.",
          isRecurringYearly: true,
          createdBy: "Office Admin",
        },
        {
          organizationId: "default",
          date: "2026-11-26",
          monthDay: "11-26",
          originYear: 2026,
          title: "Annual All-Hands & Product Showcase",
          category: "MILESTONE",
          personOrSubLabel: "Quarterly Townhall & Awards",
          icon: "milestone",
          notes: "Company-wide strategy & awards ceremony.",
          isRecurringYearly: true,
          createdBy: "HR & Operations Manager",
        },
      ],
    });
  }

  // 4. Seed Stock Vendors & GST Vendor Bills
  if ((await prisma.stockVendor.count()) === 0) {
    const vendors = [
      {
        companyName: "Blue Tokai Wholesale LLP",
        vendorName: "Siddharth Kulkarni",
        phone: "+91 98200 11221",
        email: "wholesale@bluetokai.in",
        gstin: "27AABCB4411C1Z9",
        address: "Unit 14, Lower Parel Industrial Estate, Mumbai",
        category: "Pantry & Beverages",
        notes: "Monthly roasted coffee & pantry supplies partner.",
      },
      {
        companyName: "ITC Classmate Corporate Distributors",
        vendorName: "Neha Agarwal",
        phone: "+91 98200 33442",
        email: "corporate@classmate-dist.in",
        gstin: "27AAACI7721E1Z4",
        address: "Andheri East Stationery Hub, Mumbai",
        category: "Office Stationery",
        notes: "Notebooks, markers, pens & filing folders.",
      },
      {
        companyName: "HP & JK Enterprise Print Solutions",
        vendorName: "Rajesh Shah",
        phone: "+91 98250 55663",
        email: "billing@jkprintsupplies.in",
        gstin: "24AABCJ9182F1Z2",
        address: "Navrangpura Commercial Plaza, Ahmedabad",
        category: "Printing & Toners",
        notes: "Authorized laser toner cartridges & A4 75GSM copier paper.",
      },
      {
        companyName: "Origami & Diversey Hygiene Pro",
        vendorName: "Mahesh Nair",
        phone: "+91 98200 77884",
        email: "orders@hygienepro.in",
        gstin: "27AABCO5512D1Z7",
        address: "Vashi APMC Logistics Park, Navi Mumbai",
        category: "Housekeeping Supplies",
        notes: "Eco cleaning solutions, M-fold tissues & dispensers.",
      },
    ];

    const createdVendors = [];
    for (const v of vendors) {
      createdVendors.push(await prisma.stockVendor.create({ data: v }));
    }

    const billSeeds = [
      {
        vendorId: createdVendors[0].id,
        billNumber: "VB/2026/104",
        billDate: "2026-10-28",
        dueDate: "2026-11-12",
        amount: 14280,
        taxAmount: 1980,
        status: "PAID",
        fileName: "VB-2026-104-BlueTokai.svg",
        mimeType: "image/svg+xml",
        fileSize: 820,
        fileDataUrl: makeReceiptSvgDataUrl(
          "VENDOR BILL • VB/2026/104",
          "Blue Tokai Wholesale LLP — Pantry Coffee & Beverages",
          "₹14,280"
        ),
        notes: "Oct-Nov roasted Arabica beans & cups replenishment.",
        uploadedBy: "Office Admin",
      },
      {
        vendorId: createdVendors[1].id,
        billNumber: "VB/2026/109",
        billDate: "2026-11-04",
        dueDate: "2026-11-19",
        amount: 9650,
        taxAmount: 1472,
        status: "PAID",
        fileName: "VB-2026-109-Classmate.svg",
        mimeType: "image/svg+xml",
        fileSize: 820,
        fileDataUrl: makeReceiptSvgDataUrl(
          "VENDOR BILL • VB/2026/109",
          "ITC Classmate Distributors — Stationery Stock",
          "₹9,650"
        ),
        notes: "Bulk A5 notebooks, whiteboard markers & pens.",
        uploadedBy: "HR & Operations Manager",
      },
      {
        vendorId: createdVendors[2].id,
        billNumber: "VB/2026/115",
        billDate: "2026-11-11",
        dueDate: "2026-11-26",
        amount: 22400,
        taxAmount: 3417,
        status: "PARTIAL",
        fileName: "VB-2026-115-PrintBay.svg",
        mimeType: "image/svg+xml",
        fileSize: 820,
        fileDataUrl: makeReceiptSvgDataUrl(
          "VENDOR BILL • VB/2026/115",
          "HP & JK Enterprise Print — Copier Paper & 88A Toners",
          "₹22,400"
        ),
        notes: "50% advance paid via NEFT; balance on delivery QC.",
        uploadedBy: "Office Admin",
      },
      {
        vendorId: createdVendors[3].id,
        billNumber: "VB/2026/121",
        billDate: "2026-11-16",
        dueDate: "2026-11-30",
        amount: 11800,
        taxAmount: 1800,
        status: "UNPAID",
        fileName: "VB-2026-121-HygienePro.svg",
        mimeType: "image/svg+xml",
        fileSize: 820,
        fileDataUrl: makeReceiptSvgDataUrl(
          "VENDOR BILL • VB/2026/121",
          "Origami & Diversey Hygiene Pro — Facility Disinfectants",
          "₹11,800"
        ),
        notes: "Monthly housekeeping & washroom consumables.",
        uploadedBy: "Office Admin",
      },
    ];

    await prisma.vendorBill.createMany({ data: billSeeds });
  }

  // 5. Seed Invoice Clients & Workspace Invoices (Generated + External Raised)
  if ((await prisma.invoiceClient.count()) === 0) {
    const clients = [
      {
        clientCode: "CL-101",
        clientName: "Raghavendra Rao",
        companyName: "Apex FinTech Solutions Pvt. Ltd.",
        email: "ap@apexfintech.in",
        phone: "+91 22 6188 4400",
        billingAddress: "14th Floor, One BKC Tower C, Bandra Kurla Complex",
        city: "Mumbai",
        state: "Maharashtra",
        country: "India",
        pincode: "400051",
        gstin: "27AABCA9921F1Z3",
        cin: "U65990MH2019PTC321450",
        pan: "AABCA9921F",
        website: "https://apexfintech.in",
        currency: "INR",
        paymentTerms: "Net 15 Days",
      },
      {
        clientCode: "CL-102",
        clientName: "Divya Krishnan",
        companyName: "Aether Cloud Technologies LLP",
        email: "finance@aethercloud.io",
        phone: "+91 80 4812 9900",
        billingAddress: "Suite 602, Bagmane Constellation Business Park",
        city: "Bengaluru",
        state: "Karnataka",
        country: "India",
        pincode: "560048",
        gstin: "29AAKFA8812N1Z8",
        cin: "AAK-8812",
        pan: "AAKFA8812N",
        website: "https://aethercloud.io",
        currency: "INR",
        paymentTerms: "Net 30 Days",
      },
      {
        clientCode: "CL-103",
        clientName: "Karanbir Singh",
        companyName: "Vanguard Retail & Logistics Ltd.",
        email: "accounts@vanguardlogistics.co.in",
        phone: "+91 124 429 7700",
        billingAddress: "Plot 28, DLF Cyber City Phase II",
        city: "Gurugram",
        state: "Haryana",
        country: "India",
        pincode: "122002",
        gstin: "06AAACV7712M1Z1",
        cin: "L63090HR2016PLC064210",
        pan: "AAACV7712M",
        website: "https://vanguardlogistics.co.in",
        currency: "INR",
        paymentTerms: "Net 15 Days",
      },
      {
        clientCode: "CL-104",
        clientName: "Zoya Merchant",
        companyName: "Meridian Digital Studio",
        email: "billing@meridiandigital.in",
        phone: "+91 79 4012 3300",
        billingAddress: "10th Floor, Mondeal Heights, S.G. Highway",
        city: "Ahmedabad",
        state: "Gujarat",
        country: "India",
        pincode: "380015",
        gstin: "24AABFM4419Q1Z6",
        cin: "U74999GJ2021PTC119044",
        pan: "AABFM4419Q",
        website: "https://meridiandigital.in",
        currency: "INR",
        paymentTerms: "Due on Receipt",
      },
    ];

    const createdClients = [];
    for (const c of clients) {
      createdClients.push(await prisma.invoiceClient.create({ data: c }));
    }

    const templates = await prisma.invoiceTemplate.findMany({
      orderBy: { createdAt: "asc" },
    });
    const tplPrimary = templates[0] || null;
    const tplSecondary = templates[1] || tplPrimary;

    const accountantUser = await prisma.user.findUnique({
      where: { email: "account@office.com" },
    });

    const existingInvCount = await prisma.workspaceInvoice.count();
    if (existingInvCount === 0) {
      await prisma.workspaceInvoice.createMany({
        data: [
          {
            kind: "GENERATED",
            invoiceNumber: "OP/INV/2026/0101",
            status: "PAID",
            issueDate: "2026-11-02",
            dueDate: "2026-11-17",
            currency: "INR",
            clientId: createdClients[0].id,
            templateId: tplPrimary?.id || null,
            billerName: tplPrimary?.companyName || "Samanvay Unified Operations",
            billerCompany: tplPrimary?.companyName || "Samanvay Unified Operations",
            billerEmail: tplPrimary?.companyEmail || "billing@samanvay.in",
            billerPhone: tplPrimary?.companyPhone || "+91 22 4000 8800",
            billerAddress:
              tplPrimary?.companyAddress ||
              "2nd Floor, Corporate Tech Park, Mumbai - 400001",
            billerGstin: tplPrimary?.gstin || "27AABCO1234F1Z5",
            billerCin: tplPrimary?.cin || "U72900MH2020PTC123456",
            billerPan: tplPrimary?.pan || "AABCO1234F",
            recipientName: createdClients[0].clientName,
            recipientCompany: createdClients[0].companyName,
            recipientEmail: createdClients[0].email,
            recipientPhone: createdClients[0].phone,
            recipientAddress: `${createdClients[0].billingAddress}, ${createdClients[0].city}, ${createdClients[0].state} - ${createdClients[0].pincode}`,
            recipientGstin: createdClients[0].gstin,
            placeOfSupply: "Maharashtra (27)",
            poNumber: "PO/APEX/2026/884",
            subject: "Managed Operations Portal & HRMS Retainer — Nov 2026",
            lineItemsJson: JSON.stringify([
              {
                title: "Enterprise Operations Retainer (November 2026)",
                hsn: "998314",
                qty: 1,
                rate: 150000,
                taxPercent: 18,
                amount: 150000,
              },
              {
                title: "Custom E-Sign & Payroll Integration Setup",
                hsn: "998313",
                qty: 1,
                rate: 30000,
                taxPercent: 18,
                amount: 30000,
              },
            ]),
            subtotal: 180000,
            taxMode: "CGST_SGST",
            taxTotal: 32400,
            grandTotal: 212400,
            amountPaid: 212400,
            terms: tplPrimary?.defaultTerms || "Payment due within 15 days.",
            notes: "Settled via RTGS (UTR: HDFCR5202611148891).",
            createdByName: "Office Admin",
            createdByRole: "ADMIN",
          },
          {
            kind: "GENERATED",
            invoiceNumber: "OP/INV/2026/0102",
            status: "SENT",
            issueDate: "2026-11-12",
            dueDate: "2026-11-27",
            currency: "INR",
            clientId: createdClients[1].id,
            templateId: tplPrimary?.id || null,
            billerName: tplPrimary?.companyName || "Samanvay Unified Operations",
            billerCompany: tplPrimary?.companyName || "Samanvay Unified Operations",
            billerEmail: tplPrimary?.companyEmail || "billing@samanvay.in",
            billerPhone: tplPrimary?.companyPhone || "+91 22 4000 8800",
            billerAddress:
              tplPrimary?.companyAddress ||
              "2nd Floor, Corporate Tech Park, Mumbai - 400001",
            billerGstin: tplPrimary?.gstin || "27AABCO1234F1Z5",
            recipientName: createdClients[1].clientName,
            recipientCompany: createdClients[1].companyName,
            recipientEmail: createdClients[1].email,
            recipientPhone: createdClients[1].phone,
            recipientAddress: `${createdClients[1].billingAddress}, ${createdClients[1].city}, ${createdClients[1].state}`,
            recipientGstin: createdClients[1].gstin,
            placeOfSupply: "Karnataka (29)",
            poNumber: "AC/PO/1190",
            subject: "Cloud ERP Workflow & API Audit — Q4 Milestone",
            lineItemsJson: JSON.stringify([
              {
                title: "Cloud Infrastructure & Inventory Analytics Module",
                hsn: "998314",
                qty: 1,
                rate: 125000,
                taxPercent: 18,
                amount: 125000,
              },
            ]),
            subtotal: 125000,
            taxMode: "IGST",
            taxTotal: 22500,
            grandTotal: 147500,
            amountPaid: 0,
            terms: tplPrimary?.defaultTerms || "Payment due within 15 days.",
            notes: "Inter-state supply subject to IGST 18%.",
            createdByName: "Office Admin",
            createdByRole: "ADMIN",
          },
          {
            kind: "GENERATED",
            invoiceNumber: "OPC/26-27/0041",
            status: "PARTIAL",
            issueDate: "2026-11-15",
            dueDate: "2026-11-30",
            currency: "INR",
            clientId: createdClients[3].id,
            templateId: tplSecondary?.id || null,
            billerName:
              tplSecondary?.companyName || "Samanvay Consulting & Digital LLP",
            billerCompany:
              tplSecondary?.companyName || "Samanvay Consulting & Digital LLP",
            billerEmail:
              tplSecondary?.companyEmail || "accounts@samanvay-consulting.in",
            billerAddress:
              tplSecondary?.companyAddress ||
              "Suite 904, Titanium Business Centre, Ahmedabad",
            billerGstin: tplSecondary?.gstin || "24AAKFO8877D1Z2",
            recipientName: createdClients[3].clientName,
            recipientCompany: createdClients[3].companyName,
            recipientEmail: createdClients[3].email,
            recipientPhone: createdClients[3].phone,
            recipientAddress: `${createdClients[3].billingAddress}, ${createdClients[3].city}, ${createdClients[3].state}`,
            recipientGstin: createdClients[3].gstin,
            placeOfSupply: "Gujarat (24)",
            poNumber: "MDS/RET/2026/08",
            subject: "UX Advisory & HR Design System Consulting",
            lineItemsJson: JSON.stringify([
              {
                title: "Product Design System & Portal White-Label Sprint",
                hsn: "998399",
                qty: 1,
                rate: 80000,
                taxPercent: 18,
                amount: 80000,
              },
            ]),
            subtotal: 80000,
            taxMode: "CGST_SGST",
            taxTotal: 14400,
            grandTotal: 94400,
            amountPaid: 47200,
            terms: tplSecondary?.defaultTerms || "Payable within 7 working days.",
            notes: "50% booking advance received.",
            createdByName: "HR & Operations Manager",
            createdByRole: "MANAGER",
          },
          {
            kind: "RAISED",
            invoiceNumber: "EXT/RAISED/2026/009",
            status: "SENT",
            issueDate: "2026-11-17",
            dueDate: "2026-12-02",
            currency: "INR",
            clientId: createdClients[2].id,
            templateId: tplPrimary?.id || null,
            billerName: "Accounts & External Billing",
            billerCompany: "Samanvay External Financial Desk",
            billerEmail: "account@office.com",
            billerAddress: "2nd Floor, Corporate Tech Park, Mumbai - 400001",
            billerGstin: "27AABCO1234F1Z5",
            recipientName: createdClients[2].clientName,
            recipientCompany: createdClients[2].companyName,
            recipientEmail: createdClients[2].email,
            recipientPhone: createdClients[2].phone,
            recipientAddress: `${createdClients[2].billingAddress}, ${createdClients[2].city}, ${createdClients[2].state}`,
            recipientGstin: createdClients[2].gstin,
            placeOfSupply: "Haryana (06)",
            subject: "Quarterly Reconciliation & Stock Audit Compliance",
            lineItemsJson: JSON.stringify([
              {
                title: "GST & Stock Reconciliation Professional Fee",
                hsn: "998221",
                qty: 1,
                rate: 55000,
                taxPercent: 18,
                amount: 55000,
              },
            ]),
            subtotal: 55000,
            taxMode: "IGST",
            taxTotal: 9900,
            grandTotal: 64900,
            amountPaid: 0,
            terms: "Payable within 15 days via NEFT/RTGS.",
            notes: "Raised from Accountant external billing portal.",
            createdByUserId: accountantUser?.id || null,
            createdByName: "Accounts & External Billing",
            createdByEmail: "account@office.com",
            createdByRole: "ACCOUNTANT",
          },
        ],
      });
    }
  }

  // 6. Seed Rent Properties, Lease Documents & Monthly Rent Payroll
  if ((await prisma.rentProperty.count()) === 0) {
    const hqProp = await prisma.rentProperty.create({
      data: {
        organizationId: "default",
        itemType: "PROPERTY",
        title: "Mumbai Corporate HQ — 2nd Floor, Corporate Tech Park",
        ownerName: "Oberoi Commercial Estates LLP",
        ownerPhone: "+91 22 4901 2200",
        ownerPan: "AABFO8812H",
        addressLine: "Unit 201-204, Corporate Tech Park, BKC",
        city: "Mumbai",
        state: "Maharashtra",
        country: "India",
        pincode: "400051",
        rentInDate: "2024-04-01",
        isCurrentlyRenting: true,
        rentAmount: 150000,
        tdsMode: "PERCENTAGE",
        tdsValue: 10,
        tdsAmount: 15000,
        maintenanceAmount: 12000,
        maintenancePaidBy: "ORGANIZATION",
        electricityPaidBy: "ORGANIZATION",
        municipalTaxPaidBy: "OWNER",
        securityDeposit: 900000,
        notes: "Primary corporate office lease (Sec 194I 10% TDS applicable).",
        status: "ACTIVE",
      },
    });

    const ahmedabadProp = await prisma.rentProperty.create({
      data: {
        organizationId: "default",
        itemType: "PROPERTY",
        title: "Ahmedabad Engineering Hub — Titanium Business Centre",
        ownerName: "Shivalik Infra Spaces Pvt. Ltd.",
        ownerPhone: "+91 79 4020 5500",
        ownerPan: "AABCS4410R",
        addressLine: "Suite 904, Titanium Business Centre, Prahladnagar",
        city: "Ahmedabad",
        state: "Gujarat",
        country: "India",
        pincode: "380054",
        rentInDate: "2025-01-01",
        isCurrentlyRenting: true,
        rentAmount: 75000,
        tdsMode: "PERCENTAGE",
        tdsValue: 10,
        tdsAmount: 7500,
        maintenanceAmount: 6500,
        maintenancePaidBy: "ORGANIZATION",
        electricityPaidBy: "ORGANIZATION",
        municipalTaxPaidBy: "OWNER",
        securityDeposit: 450000,
        notes: "Engineering & print studio branch facility.",
        status: "ACTIVE",
      },
    });

    await prisma.rentDocument.createMany({
      data: [
        {
          propertyId: hqProp.id,
          organizationId: "default",
          category: "RENT_AGREEMENT",
          title: "Registered Leave & License Agreement — Mumbai Corporate HQ",
          billingMonth: "2026-11",
          billAmount: 150000,
          paidBy: "ORGANIZATION",
          fileName: "Mumbai-HQ-Lease-Agreement.svg",
          mimeType: "image/svg+xml",
          fileSize: 840,
          fileData: makeReceiptSvgDataUrl(
            "LEASE AGREEMENT • MUMBAI HQ",
            "Oberoi Commercial Estates LLP (2024 - 2027)",
            "₹1,50,000 / mo"
          ),
          notes: "36-month registered corporate lease agreement.",
          uploadedByName: "Office Admin",
        },
        {
          propertyId: ahmedabadProp.id,
          organizationId: "default",
          category: "RENT_AGREEMENT",
          title: "Commercial Office Lease — Ahmedabad Engineering Hub",
          billingMonth: "2026-11",
          billAmount: 75000,
          paidBy: "ORGANIZATION",
          fileName: "Ahmedabad-Hub-Lease.svg",
          mimeType: "image/svg+xml",
          fileSize: 840,
          fileData: makeReceiptSvgDataUrl(
            "LEASE AGREEMENT • AHMEDABAD HUB",
            "Shivalik Infra Spaces Pvt. Ltd. (2025 - 2028)",
            "₹75,000 / mo"
          ),
          notes: "24-month commercial branch office lease.",
          uploadedByName: "Office Admin",
        },
      ],
    });

    await prisma.rentPayrollRecord.createMany({
      data: [
        {
          propertyId: hqProp.id,
          organizationId: "default",
          month: "2026-10",
          propertyTitle: hqProp.title,
          itemType: "PROPERTY",
          ownerName: hqProp.ownerName,
          grossRent: 150000,
          tdsMode: "PERCENTAGE",
          tdsValue: 10,
          tdsAmount: 15000,
          netRentPayable: 135000,
          status: "PAID",
          paidDate: "2026-10-05",
          remarks: "Settled via NEFT after 10% u/s 194I TDS deduction.",
        },
        {
          propertyId: ahmedabadProp.id,
          organizationId: "default",
          month: "2026-10",
          propertyTitle: ahmedabadProp.title,
          itemType: "PROPERTY",
          ownerName: ahmedabadProp.ownerName,
          grossRent: 75000,
          tdsMode: "PERCENTAGE",
          tdsValue: 10,
          tdsAmount: 7500,
          netRentPayable: 67500,
          status: "PAID",
          paidDate: "2026-10-05",
          remarks: "Paid for October 2026.",
        },
        {
          propertyId: hqProp.id,
          organizationId: "default",
          month: "2026-11",
          propertyTitle: hqProp.title,
          itemType: "PROPERTY",
          ownerName: hqProp.ownerName,
          grossRent: 150000,
          tdsMode: "PERCENTAGE",
          tdsValue: 10,
          tdsAmount: 15000,
          netRentPayable: 135000,
          status: "PENDING",
          remarks: "Scheduled for November rent cycle.",
        },
      ],
    });
  }

  // 7. Seed a Completed / Closed Advance Loan + No-Dues Certificate (NOC)
  const closedLoanExists = await prisma.employeeLoan.findFirst({
    where: { status: "CLOSED" },
  });
  const snehaEmp = await prisma.employee.findUnique({
    where: { empCode: "EMP-104" },
  });
  if (!closedLoanExists && snehaEmp) {
    const nocDoc = await prisma.employeeDocument.create({
      data: {
        employeeId: snehaEmp.id,
        category: "LOAN_ADVANCE_DOC",
        title:
          "Loan Closure & No-Dues Certificate (LN/2026/0003) — Two-Wheeler EV Commute Advance",
        description:
          "System-generated Loan Closure & No-Dues Certificate (NOC) confirming full settlement of ₹24,000.",
        financialYear: "2026-27",
        fileName: "Loan-Closure-NOC-LN-2026-0003.svg",
        mimeType: "image/svg+xml",
        fileSize: 880,
        fileDataUrl: makeReceiptSvgDataUrl(
          "NO-DUES CERTIFICATE (NOC) • LN/2026/0003",
          "Sneha Kulkarni (EMP-104) — All 3 EMIs Collected & Settled",
          "₹24,000 CLOSED"
        ),
        allowDownload: true,
        requiresESign: false,
        eSignStatus: "NONE",
        uploadedByName: "Office Admin",
        uploadedByRole: "ADMIN",
        status: "APPROVED",
      },
    });

    await prisma.employeeLoan.create({
      data: {
        loanNumber: "LN/2026/0003",
        kind: "SALARY_ADVANCE",
        employeeId: snehaEmp.id,
        title: "Two-Wheeler EV Commute Advance",
        purposeNotes:
          "Interest-free employee commute advance settled over 3 monthly EMIs.",
        principalAmount: 24000,
        isInterestFree: true,
        interestRateAnnual: 0,
        interestType: "REDUCING",
        emiInputMode: "TENURE_MONTHS",
        tenureMonths: 3,
        monthlyEmiAmount: 8000,
        totalInterestAmount: 0,
        totalPayableAmount: 24000,
        totalCollectedAmount: 24000,
        remainingBalance: 0,
        requestDate: "2026-08-01",
        disbursementDate: "2026-08-03",
        emiStartMonth: "2026-08",
        disbursementMode: "BANK_IMPS_RTGS_UPI",
        disbursementRef: "IMPS2026080399124",
        status: "CLOSED",
        approvedByName: "Office Admin",
        proposedByName: "Office Admin",
        disbursedByName: "Office Admin",
        closureLetterAutoIssue: true,
        closureLetterRequiresESign: false,
        closureDocumentId: nocDoc.id,
        closedAt: new Date("2026-10-31T18:00:00Z"),
        closureRemarks: "All 3 installments settled on time; NOC issued in Vault.",
        createdByName: "Sneha Kulkarni",
        createdByRole: "EMPLOYEE",
        installments: {
          create: [
            {
              installmentNo: 1,
              month: "2026-08",
              dueDate: "2026-08-31",
              openingBalance: 24000,
              scheduledEmi: 8000,
              principalComponent: 8000,
              interestComponent: 0,
              closingBalance: 16000,
              collectionStatus: "COLLECTED",
              collectedAmount: 8000,
              collectedDate: "2026-08-31",
              paymentMethod: "SALARY_DEDUCTION",
              recordedByName: "Office Admin",
            },
            {
              installmentNo: 2,
              month: "2026-09",
              dueDate: "2026-09-30",
              openingBalance: 16000,
              scheduledEmi: 8000,
              principalComponent: 8000,
              interestComponent: 0,
              closingBalance: 8000,
              collectionStatus: "COLLECTED",
              collectedAmount: 8000,
              collectedDate: "2026-09-30",
              paymentMethod: "SALARY_DEDUCTION",
              recordedByName: "Office Admin",
            },
            {
              installmentNo: 3,
              month: "2026-10",
              dueDate: "2026-10-31",
              openingBalance: 8000,
              scheduledEmi: 8000,
              principalComponent: 8000,
              interestComponent: 0,
              closingBalance: 0,
              collectionStatus: "COLLECTED",
              collectedAmount: 8000,
              collectedDate: "2026-10-31",
              paymentMethod: "SALARY_DEDUCTION",
              recordedByName: "Office Admin",
            },
          ],
        },
      },
    });
  }

  // 7B. Seed 2nd Demo Organization: Nexora Labs (org_nexora_labs) — 100% Idempotent
  const nexoraPortalTheme = parsePortalThemeConfig({
    presetId: "emerald",
    primaryColor: "#0f766e",
    sidebarStyle: "dark",
    sidebarBg: "#0b172a",
    sidebarText: "#f1f5f9",
    sidebarBorder: "#1e293b",
    topbarBg: "#ffffff",
    canvasBg: "#f4f7fa",
  });

  const nexoraPayslipConfig = {
    ...parsePayslipConfig(null),
    logoSource: "ORGANIZATION" as const,
    customLogoUrl: null,
    faviconSource: "LOGO" as const,
    customFaviconUrl: null,
    sidebarTitleSource: "BRAND_NAME" as const,
    showSidebarTagline: true,
    accentTheme: "EMERALD" as const,
  };

  const nexoraContacts = [
    {
      id: "nexora_ceo",
      label: "CEO",
      name: "Siddharth Desai",
      phone: "+91 79 4800 9201",
      email: "siddharth@nexoralabs.in",
      isPrimary: true,
    },
    {
      id: "nexora_accounts",
      label: "Accounts & Billing",
      name: "Kavita Shah",
      phone: "+91 79 4800 9205",
      email: "billing@nexoralabs.in",
      isPrimary: false,
    },
  ];

  await prisma.attendancePolicy.upsert({
    where: { id: "org_nexora_labs" },
    update: {
      brandName: "Nexora Labs",
      companyName: "Nexora Digital Labs Pvt. Ltd.",
      companyTagline: "CLOUD ENGINEERING & STUDIO",
      companyLogo: "/brand/nexora-icon.svg",
      companyAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
      companyEmail: "hello@nexoralabs.in",
      companyPhone: "+91 79 4800 9200",
      companyWebsite: "https://nexoralabs.in",
      companyGstin: "24AABCN8842K1Z9",
      companyTan: "AHMN08842K",
      companyCin: "U72900GJ2023PTC148842",
      companyTaxId: "24AABCN8842K1Z9",
      companyContactsJson: JSON.stringify(nexoraContacts),
      portalThemeJson: JSON.stringify(nexoraPortalTheme),
      payslipConfigJson: JSON.stringify(nexoraPayslipConfig),
      isDefault: false,
      isActive: true,
    },
    create: {
      id: "org_nexora_labs",
      brandName: "Nexora Labs",
      companyName: "Nexora Digital Labs Pvt. Ltd.",
      companyTagline: "CLOUD ENGINEERING & STUDIO",
      companyLogo: "/brand/nexora-icon.svg",
      companyAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
      companyEmail: "hello@nexoralabs.in",
      companyPhone: "+91 79 4800 9200",
      companyWebsite: "https://nexoralabs.in",
      companyGstin: "24AABCN8842K1Z9",
      companyTan: "AHMN08842K",
      companyCin: "U72900GJ2023PTC148842",
      companyTaxId: "24AABCN8842K1Z9",
      companyContactsJson: JSON.stringify(nexoraContacts),
      portalThemeJson: JSON.stringify(nexoraPortalTheme),
      payslipConfigJson: JSON.stringify(nexoraPayslipConfig),
      workingDays: "1,2,3,4,5",
      weeklyWorkingHours: 45,
      salaryDivisorMode: "WORKING_DAYS",
      defaultYearlyFreeLeave: 14,
      maxFreeLeavePerMonth: 2,
      maxConsecutiveFreeLeave: 4,
      isDefault: false,
      isActive: true,
    },
  });

  // Upsert Nexora Labs Official Letterhead Template in Document Studio (HrRecord)
  const nexoraLetterheadConfig = parseLetterheadConfig(
    JSON.stringify({
      useOrgDefaults: true,
      syncOrgBrandColors: false,
      companyName: "Nexora Digital Labs Pvt. Ltd.",
      tagline: "CLOUD ENGINEERING & STUDIO",
      logoSource: "ORGANIZATION",
      customLogoUrl: "/brand/nexora-icon.svg",
      gstin: "24AABCN8842K1Z9",
      cin: "U72900GJ2023PTC148842",
      tin: "AHMN08842K",
      pan: "AABCN8842K",
      registeredAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
      phone: "+91 79 4800 9200",
      email: "hello@nexoralabs.in",
      website: "https://nexoralabs.in",
      jurisdictionCity: "Gandhinagar",
      primaryColor: "#0f766e",
      secondaryColor: "#14b8a6",
      headingColor: "#0b172a",
      contactIconColorMode: "PRIMARY",
      contactIconColor: "#0f766e",
      headerDividerStyle: "ACCENT_BAR",
      headerDivider: {
        followTheme: true,
        color1: "#0f766e",
        color2: "#14b8a6",
        color3: "#0b172a",
        useThirdStop: false,
        splitPercent: 68,
        gradientAngle: 90,
        fadeOut: true,
        thicknessPx: 0,
      },
      signatoryName: "Authorized Signatory — Nexora Digital Labs Pvt. Ltd.",
      signatoryDesignation: "Chief Executive Officer",
      signatoryDepartment: "Executive & People Operations",
      customFooterNote:
        "Official communication issued by Nexora Digital Labs Pvt. Ltd. — GIFT City, Gandhinagar.",
    }),
    {
      brandName: "Nexora Labs",
      companyName: "Nexora Digital Labs Pvt. Ltd.",
      companyTagline: "CLOUD ENGINEERING & STUDIO",
      companyAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
      companyLogo: "/brand/nexora-icon.svg",
      companyEmail: "hello@nexoralabs.in",
      companyPhone: "+91 79 4800 9200",
      companyWebsite: "https://nexoralabs.in",
      companyTaxId: "GSTIN: 24AABCN8842K1Z9 • TAN: AHMN08842K • CIN: U72900GJ2023PTC148842",
    }
  );

  const nexoraLetterheadMeta = JSON.stringify({
    name: "Nexora Labs Official Letterhead",
    description:
      "Emerald & Deep Slate corporate letterhead for Nexora Digital Labs Pvt. Ltd.",
    organizationId: "org_nexora_labs",
    isDefault: true,
    config: nexoraLetterheadConfig,
  });

  const existingNexoraLh = await prisma.hrRecord.findFirst({
    where: {
      module: "DOCUMENTS",
      category: "LETTERHEAD_TEMPLATE",
      title: "Nexora Labs Official Letterhead",
    },
  });
  if (existingNexoraLh) {
    await prisma.hrRecord.update({
      where: { id: existingNexoraLh.id },
      data: {
        status: "DEFAULT",
        subtitle: "org_nexora_labs",
        metaJson: nexoraLetterheadMeta,
      },
    });
  } else {
    await prisma.hrRecord.create({
      data: {
        module: "DOCUMENTS",
        category: "LETTERHEAD_TEMPLATE",
        title: "Nexora Labs Official Letterhead",
        subtitle: "org_nexora_labs",
        status: "DEFAULT",
        metaJson: nexoraLetterheadMeta,
      },
    });
  }

  // Upsert 3 Nexora Labs Employees (EMP-107, EMP-108, EMP-109)
  const nexoraEmployeesData = [
    {
      empCode: "EMP-107",
      firstName: "Kabir",
      lastName: "Malhotra",
      name: "Kabir Malhotra",
      email: "kabir@nexoralabs.in",
      workEmail: "kabir@nexoralabs.in",
      phone: "+91 98250 88107",
      gender: "Male",
      dob: "1992-07-18",
      joinDate: "2023-04-01",
      department: "Cloud Engineering",
      designation: "Principal Cloud Architect",
      shiftName: "Studio Flex Shift (09:30 - 18:30)",
      organizationId: "org_nexora_labs",
      company: "Nexora Digital Labs Pvt. Ltd.",
      workLocation: "GIFT City Tech Tower, Gandhinagar",
      city: "Gandhinagar",
      state: "Gujarat",
      country: "India",
      monthlySalary: 115000,
      basicSalary: 57500,
      hraSalary: 34500,
      specialAllowance: 23000,
      pfDeduction: 1800,
      ptDeduction: 200,
      tdsDeduction: 7500,
      bankName: "HDFC Bank",
      bankAccountNo: "501008810744",
      ifscCode: "HDFC0004912",
      panNumber: "AKMPM8107K",
    },
    {
      empCode: "EMP-108",
      firstName: "Meera",
      lastName: "Nair",
      name: "Meera Nair",
      email: "meera@nexoralabs.in",
      workEmail: "meera@nexoralabs.in",
      phone: "+91 98250 88108",
      gender: "Female",
      dob: "1995-03-22",
      joinDate: "2023-09-15",
      department: "Product Studio",
      designation: "Lead Design Systems Engineer",
      shiftName: "Studio Flex Shift (09:30 - 18:30)",
      organizationId: "org_nexora_labs",
      company: "Nexora Digital Labs Pvt. Ltd.",
      workLocation: "GIFT City Tech Tower, Gandhinagar",
      city: "Ahmedabad",
      state: "Gujarat",
      country: "India",
      monthlySalary: 92000,
      basicSalary: 46000,
      hraSalary: 27600,
      specialAllowance: 18400,
      pfDeduction: 1800,
      ptDeduction: 200,
      tdsDeduction: 4800,
      bankName: "ICICI Bank",
      bankAccountNo: "002401881089",
      ifscCode: "ICIC0000189",
      panNumber: "BMNPN8108M",
    },
    {
      empCode: "EMP-109",
      firstName: "Devansh",
      lastName: "Patel",
      name: "Devansh Patel",
      email: "devansh@nexoralabs.in",
      workEmail: "devansh@nexoralabs.in",
      phone: "+91 98250 88109",
      gender: "Male",
      dob: "1997-10-09",
      joinDate: "2024-06-03",
      department: "Cloud Engineering",
      designation: "Full-Stack Engineer",
      shiftName: "Studio Flex Shift (09:30 - 18:30)",
      organizationId: "org_nexora_labs",
      company: "Nexora Digital Labs Pvt. Ltd.",
      workLocation: "GIFT City Tech Tower, Gandhinagar",
      city: "Gandhinagar",
      state: "Gujarat",
      country: "India",
      monthlySalary: 78000,
      basicSalary: 39000,
      hraSalary: 23400,
      specialAllowance: 15600,
      pfDeduction: 1800,
      ptDeduction: 200,
      tdsDeduction: 3200,
      bankName: "Kotak Mahindra Bank",
      bankAccountNo: "881109245610",
      ifscCode: "KKBK0000811",
      panNumber: "CDPPP8109D",
    },
  ];

  const nexoraEmployees: Record<string, { id: string; name: string; empCode: string; email: string; designation: string; department: string; joinDate: string }> = {};
  for (const empData of nexoraEmployeesData) {
    const saved = await prisma.employee.upsert({
      where: { empCode: empData.empCode },
      update: empData,
      create: empData,
    });
    nexoraEmployees[empData.empCode] = {
      id: saved.id,
      name: saved.name,
      empCode: saved.empCode,
      email: saved.email || empData.email,
      designation: saved.designation,
      department: saved.department,
      joinDate: saved.joinDate,
    };
  }

  // Upsert Nexora Labs Official GST Invoice Template
  const nexoraInvoiceTemplateData = {
    name: "Nexora Labs Official GST Template",
    description:
      "Official GST Tax Invoice & Credit Note template for Nexora Digital Labs Pvt. Ltd.",
    isDefault: false,
    organizationId: "org_nexora_labs",
    companyName: "Nexora Digital Labs Pvt. Ltd.",
    companyTagline: "CLOUD ENGINEERING & STUDIO",
    companyLogo: "/brand/nexora-icon.svg",
    companyAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
    companyEmail: "billing@nexoralabs.in",
    companyPhone: "+91 79 4800 9200",
    companyWebsite: "https://nexoralabs.in",
    gstin: "24AABCN8842K1Z9",
    cin: "U72900GJ2023PTC148842",
    pan: "AABCN8842K",
    bankName: "HDFC Bank",
    bankAccountNo: "50200088421901",
    bankIfsc: "HDFC0004912",
    bankBranch: "GIFT City Branch, Gandhinagar",
    upiId: "nexoralabs@hdfcbank",
    signatoryName: "Siddharth Desai",
    signatoryDesignation: "CEO — Nexora Digital Labs Pvt. Ltd.",
    invoicePrefix: "NX",
    defaultCurrency: "INR",
    defaultTerms:
      "Payment due within 15 days of invoice date. Please quote invoice number in NEFT/RTGS remarks.",
    defaultNotes: "Thank you for partnering with Nexora Digital Labs Pvt. Ltd.",
    styleConfigJson: JSON.stringify({
      layoutPreset: "MODERN_STRIPE",
      documentHeading: "TAX INVOICE",
      primaryColor: "#0f766e",
      accentColor: "#14b8a6",
      headerBgColor: "#f0fdfa",
      headerTextColor: "#0b172a",
      tableHeaderBg: "#0b172a",
      tableHeaderTextColor: "#ffffff",
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      fontScale: "MD",
      density: "COMFORTABLE",
      borderStyle: "SUBTLE",
      logoPosition: "LEFT",
      logoWidthPx: 96,
      showLogo: true,
      showTagline: true,
      showGstin: true,
      showCin: true,
      showPan: true,
      showClientLogo: true,
      showPlaceOfSupply: true,
      showPoNumber: true,
      showSubject: true,
      showHsnSac: true,
      showDiscountCol: true,
      showTaxCol: true,
      showAmountInWords: true,
      showBankDetails: true,
      showUpiQrHint: true,
      showTerms: true,
      showNotes: true,
      showSignatory: true,
      zebraRows: true,
    }),
  };

  const existingNexoraTpl = await prisma.invoiceTemplate.findFirst({
    where: { name: "Nexora Labs Official GST Template" },
  });
  const nexoraTpl = existingNexoraTpl
    ? await prisma.invoiceTemplate.update({
        where: { id: existingNexoraTpl.id },
        data: nexoraInvoiceTemplateData,
      })
    : await prisma.invoiceTemplate.create({
        data: nexoraInvoiceTemplateData,
      });

  // Upsert Nexora Billing Client: Aarambh Cloud Systems Pvt. Ltd.
  const nexoraClient = await prisma.invoiceClient.upsert({
    where: { clientCode: "CL-NX-101" },
    update: {
      clientName: "Nikhil Deshpande",
      companyName: "Aarambh Cloud Systems Pvt. Ltd.",
      email: "ap@aarambhcloud.in",
      phone: "+91 22 6814 5500",
      billingAddress: "Suite 1104, Peninsula Corporate Park, Lower Parel",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      pincode: "400013",
      gstin: "27AABCA9921M1Z2",
      cin: "U72900MH2021PTC361992",
      pan: "AABCA9921M",
      website: "https://aarambhcloud.in",
      currency: "INR",
      paymentTerms: "Net 15 Days",
    },
    create: {
      clientCode: "CL-NX-101",
      clientName: "Nikhil Deshpande",
      companyName: "Aarambh Cloud Systems Pvt. Ltd.",
      email: "ap@aarambhcloud.in",
      phone: "+91 22 6814 5500",
      billingAddress: "Suite 1104, Peninsula Corporate Park, Lower Parel",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      pincode: "400013",
      gstin: "27AABCA9921M1Z2",
      cin: "U72900MH2021PTC361992",
      pan: "AABCA9921M",
      website: "https://aarambhcloud.in",
      currency: "INR",
      paymentTerms: "Net 15 Days",
    },
  });

  // Upsert 2 Branded Nexora GST Invoices + 1 Credit Note
  const nexoraBankJson = JSON.stringify({
    bankName: "HDFC Bank",
    accountNo: "50200088421901",
    ifsc: "HDFC0004912",
    branch: "GIFT City Branch, Gandhinagar",
    upiId: "nexoralabs@hdfcbank",
  });

  const nexoraInvoices = [
    {
      kind: "GENERATED",
      docType: "INV",
      invoiceNumber: "NX-2026-001",
      gstMetaJson: JSON.stringify({
        supplyType: "B2B",
        reverseCharge: false,
        organizationId: "org_nexora_labs",
      }),
      status: "PAID",
      issueDate: "2026-10-18",
      dueDate: "2026-11-02",
      currency: "INR",
      clientId: nexoraClient.id,
      templateId: nexoraTpl.id,
      billerName: "Nexora Digital Labs Pvt. Ltd.",
      billerCompany: "Nexora Digital Labs Pvt. Ltd.",
      billerEmail: "billing@nexoralabs.in",
      billerPhone: "+91 79 4800 9200",
      billerAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
      billerGstin: "24AABCN8842K1Z9",
      billerCin: "U72900GJ2023PTC148842",
      billerPan: "AABCN8842K",
      billerLogo: "/brand/nexora-icon.svg",
      recipientName: nexoraClient.clientName,
      recipientCompany: nexoraClient.companyName,
      recipientEmail: nexoraClient.email,
      recipientPhone: nexoraClient.phone,
      recipientAddress: `${nexoraClient.billingAddress}, ${nexoraClient.city}, ${nexoraClient.state} - ${nexoraClient.pincode}`,
      recipientGstin: nexoraClient.gstin,
      recipientCin: nexoraClient.cin,
      placeOfSupply: "Maharashtra (27)",
      poNumber: "ACS/PO/2026/412",
      subject: "Kubernetes Multi-Region Architecture & Edge Platform Delivery",
      lineItemsJson: JSON.stringify([
        {
          title: "Cloud Platform Architecture & Zero-Downtime Migration",
          hsn: "998314",
          qty: 1,
          rate: 180000,
          taxPercent: 18,
          amount: 180000,
        },
        {
          title: "Observability & Automated CI/CD Pipeline Setup",
          hsn: "998313",
          qty: 1,
          rate: 60000,
          taxPercent: 18,
          amount: 60000,
        },
      ]),
      subtotal: 240000,
      taxMode: "IGST",
      taxTotal: 43200,
      grandTotal: 283200,
      amountPaid: 283200,
      bankDetailsJson: nexoraBankJson,
      signatoryName: "Siddharth Desai",
      signatoryDesignation: "CEO — Nexora Digital Labs Pvt. Ltd.",
      terms: nexoraTpl.defaultTerms,
      notes: "Paid in full via RTGS (UTR: HDFCR5202610309184).",
      styleConfigJson: nexoraTpl.styleConfigJson,
      createdByName: "Office Admin",
      createdByRole: "ADMIN",
    },
    {
      kind: "GENERATED",
      docType: "INV",
      invoiceNumber: "NX-2026-002",
      gstMetaJson: JSON.stringify({
        supplyType: "B2B",
        reverseCharge: false,
        organizationId: "org_nexora_labs",
      }),
      status: "SENT",
      issueDate: "2026-11-10",
      dueDate: "2026-11-25",
      currency: "INR",
      clientId: nexoraClient.id,
      templateId: nexoraTpl.id,
      billerName: "Nexora Digital Labs Pvt. Ltd.",
      billerCompany: "Nexora Digital Labs Pvt. Ltd.",
      billerEmail: "billing@nexoralabs.in",
      billerPhone: "+91 79 4800 9200",
      billerAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
      billerGstin: "24AABCN8842K1Z9",
      billerCin: "U72900GJ2023PTC148842",
      billerPan: "AABCN8842K",
      billerLogo: "/brand/nexora-icon.svg",
      recipientName: nexoraClient.clientName,
      recipientCompany: nexoraClient.companyName,
      recipientEmail: nexoraClient.email,
      recipientPhone: nexoraClient.phone,
      recipientAddress: `${nexoraClient.billingAddress}, ${nexoraClient.city}, ${nexoraClient.state} - ${nexoraClient.pincode}`,
      recipientGstin: nexoraClient.gstin,
      recipientCin: nexoraClient.cin,
      placeOfSupply: "Maharashtra (27)",
      poNumber: "ACS/PO/2026/489",
      subject: "Design System Engineering & Next.js Studio Sprint — Nov 2026",
      lineItemsJson: JSON.stringify([
        {
          title: "Enterprise UI Component Library & Token Architecture",
          hsn: "998314",
          qty: 1,
          rate: 165000,
          taxPercent: 18,
          amount: 165000,
        },
      ]),
      subtotal: 165000,
      taxMode: "IGST",
      taxTotal: 29700,
      grandTotal: 194700,
      amountPaid: 0,
      bankDetailsJson: nexoraBankJson,
      signatoryName: "Siddharth Desai",
      signatoryDesignation: "CEO — Nexora Digital Labs Pvt. Ltd.",
      terms: nexoraTpl.defaultTerms,
      notes: "Inter-state B2B supply from Gujarat (24) to Maharashtra (27) — IGST 18%.",
      styleConfigJson: nexoraTpl.styleConfigJson,
      createdByName: "Office Admin",
      createdByRole: "ADMIN",
    },
    {
      kind: "GENERATED",
      docType: "CRN",
      invoiceNumber: "NX-CRN-2026-001",
      gstMetaJson: JSON.stringify({
        supplyType: "B2B",
        originalInvoiceNumber: "NX-2026-001",
        originalInvoiceDate: "2026-10-18",
        creditNoteReason: "Post-delivery scope optimization credit adjustment",
        organizationId: "org_nexora_labs",
      }),
      status: "SENT",
      issueDate: "2026-11-14",
      dueDate: "2026-11-29",
      currency: "INR",
      clientId: nexoraClient.id,
      templateId: nexoraTpl.id,
      billerName: "Nexora Digital Labs Pvt. Ltd.",
      billerCompany: "Nexora Digital Labs Pvt. Ltd.",
      billerEmail: "billing@nexoralabs.in",
      billerPhone: "+91 79 4800 9200",
      billerAddress: "402, GIFT City Tech Tower, Gandhinagar, Gujarat 382355",
      billerGstin: "24AABCN8842K1Z9",
      billerCin: "U72900GJ2023PTC148842",
      billerPan: "AABCN8842K",
      billerLogo: "/brand/nexora-icon.svg",
      recipientName: nexoraClient.clientName,
      recipientCompany: nexoraClient.companyName,
      recipientEmail: nexoraClient.email,
      recipientPhone: nexoraClient.phone,
      recipientAddress: `${nexoraClient.billingAddress}, ${nexoraClient.city}, ${nexoraClient.state} - ${nexoraClient.pincode}`,
      recipientGstin: nexoraClient.gstin,
      recipientCin: nexoraClient.cin,
      placeOfSupply: "Maharashtra (27)",
      poNumber: "ACS/PO/2026/412",
      subject: "GST Credit Note against Invoice NX-2026-001",
      lineItemsJson: JSON.stringify([
        {
          title: "Scope Adjustment Credit — CI/CD Telemetry Add-on Waiver",
          hsn: "998313",
          qty: 1,
          rate: 20000,
          taxPercent: 18,
          amount: 20000,
        },
      ]),
      subtotal: 20000,
      taxMode: "IGST",
      taxTotal: 3600,
      grandTotal: 23600,
      amountPaid: 0,
      bankDetailsJson: nexoraBankJson,
      signatoryName: "Siddharth Desai",
      signatoryDesignation: "CEO — Nexora Digital Labs Pvt. Ltd.",
      terms: "Credit adjustable against upcoming invoice NX-2026-002.",
      notes: "Issued under Section 34 of the CGST Act against NX-2026-001.",
      styleConfigJson: nexoraTpl.styleConfigJson,
      createdByName: "Office Admin",
      createdByRole: "ADMIN",
    },
  ];

  for (const inv of nexoraInvoices) {
    const existing = await prisma.workspaceInvoice.findFirst({
      where: { invoiceNumber: inv.invoiceNumber },
    });
    if (existing) {
      await prisma.workspaceInvoice.update({
        where: { id: existing.id },
        data: inv,
      });
    } else {
      await prisma.workspaceInvoice.create({ data: inv });
    }
  }

  // Upsert 2 Issued Nexora Letterhead Employee Documents (Offer Letter & NDA with E-Sign markers)
  const kabirNx = nexoraEmployees["EMP-107"];
  const meeraNx = nexoraEmployees["EMP-108"];

  if (kabirNx) {
    const offerBuilt = buildStandaloneDocumentHtmlDataUrl({
      letterhead: nexoraLetterheadConfig,
      orgLogoUrl: "/brand/nexora-icon.svg",
      documentTitle: "OFFER OF EMPLOYMENT",
      subjectLine: "Appointment as Principal Cloud Architect — Nexora Labs",
      refNumber: "NX/HR/OFR/2026/107",
      issueDate: "2026-11-05",
      recipient: {
        name: kabirNx.name,
        empCode: kabirNx.empCode,
        designation: kabirNx.designation,
        department: kabirNx.department,
        email: kabirNx.email,
        address: "Gandhinagar, Gujarat, India",
      },
      honorific: "Mr.",
      showRecipientBlock: true,
      showCandidateAcceptance: true,
      acceptanceLabel: "Accepted & E-Signed by Employee",
      allowRecipientESign: true,
      renderedBody: [
        "Dear Kabir Malhotra,",
        "",
        "We are pleased to confirm your appointment as Principal Cloud Architect in the Cloud Engineering division at Nexora Digital Labs Pvt. Ltd., based at GIFT City Tech Tower, Gandhinagar.",
        "",
        "Your total monthly gross compensation is INR 1,15,000 (Basic: INR 57,500, HRA: INR 34,500, Special Allowance: INR 23,000), subject to statutory PF, PT, and TDS deductions.",
        "",
        "Please review and digitally sign this Offer Letter using the E-Sign block below to confirm your acceptance.",
      ].join("\n"),
    });

    const offerTitle = "Offer Letter — Kabir Malhotra (Nexora Labs)";
    const existingOffer = await prisma.employeeDocument.findFirst({
      where: { employeeId: kabirNx.id, title: offerTitle },
    });
    const offerPayload = {
      employeeId: kabirNx.id,
      category: "OFFER_CONTRACT",
      title: offerTitle,
      description:
        "Official Nexora Digital Labs Pvt. Ltd. employment offer letter issued on emerald corporate letterhead.",
      financialYear: "2026-27",
      fileName: "Nexora-Offer-Letter-EMP-107.html",
      mimeType: "text/html",
      fileSize: offerBuilt.sizeBytes,
      fileDataUrl: offerBuilt.dataUrl,
      allowDownload: true,
      requiresESign: true,
      eSignStatus: "PENDING",
      eSignLabel: "Accepted & E-Signed by Employee",
      uploadedByName: "Office Admin",
      uploadedByRole: "ADMIN",
      status: "APPROVED",
    };
    if (existingOffer) {
      await prisma.employeeDocument.update({
        where: { id: existingOffer.id },
        data: offerPayload,
      });
    } else {
      await prisma.employeeDocument.create({ data: offerPayload });
    }
  }

  if (meeraNx) {
    const ndaBuilt = buildStandaloneDocumentHtmlDataUrl({
      letterhead: nexoraLetterheadConfig,
      orgLogoUrl: "/brand/nexora-icon.svg",
      documentTitle: "NON-DISCLOSURE AGREEMENT (NDA)",
      subjectLine: "Confidentiality & Intellectual Property Protection — Nexora Labs",
      refNumber: "NX/HR/NDA/2026/108",
      issueDate: "2026-11-08",
      recipient: {
        name: meeraNx.name,
        empCode: meeraNx.empCode,
        designation: meeraNx.designation,
        department: meeraNx.department,
        email: meeraNx.email,
        address: "Ahmedabad, Gujarat, India",
      },
      honorific: "Ms.",
      showRecipientBlock: true,
      showCandidateAcceptance: true,
      acceptanceLabel: "Agreed, Acknowledged & E-Signed",
      allowRecipientESign: true,
      renderedBody: [
        "This Mutual Non-Disclosure & IP Assignment Agreement is entered into between Nexora Digital Labs Pvt. Ltd. (GIFT City, Gandhinagar) and Meera Nair (EMP-108).",
        "",
        "1. Confidential Information: All proprietary cloud architecture, design systems, source code, client specifications, and financial records remain strictly confidential.",
        "",
        "2. Intellectual Property: All work product created during the course of employment with Nexora Digital Labs Pvt. Ltd. vests exclusively with the Company.",
        "",
        "3. Governing Law: This agreement is governed by the laws of India with jurisdiction in Gandhinagar, Gujarat.",
      ].join("\n"),
    });

    const ndaTitle = "Non-Disclosure Agreement (NDA) — Meera Nair (Nexora Labs)";
    const existingNda = await prisma.employeeDocument.findFirst({
      where: { employeeId: meeraNx.id, title: ndaTitle },
    });
    const ndaPayload = {
      employeeId: meeraNx.id,
      category: "NDA_AGREEMENT",
      title: ndaTitle,
      description:
        "Nexora Labs confidentiality & IP protection agreement issued on official letterhead.",
      financialYear: "2026-27",
      fileName: "Nexora-NDA-EMP-108.html",
      mimeType: "text/html",
      fileSize: ndaBuilt.sizeBytes,
      fileDataUrl: ndaBuilt.dataUrl,
      allowDownload: true,
      requiresESign: true,
      eSignStatus: "PENDING",
      eSignLabel: "Agreed, Acknowledged & E-Signed",
      uploadedByName: "Office Admin",
      uploadedByRole: "ADMIN",
      status: "APPROVED",
    };
    if (existingNda) {
      await prisma.employeeDocument.update({
        where: { id: existingNda.id },
        data: ndaPayload,
      });
    } else {
      await prisma.employeeDocument.create({ data: ndaPayload });
    }
  }

  // Upsert Nexora Labs Announcement
  const nexoraAnnTitle = "Nexora Labs Q4 Cloud Studio Launch & GIFT City Townhall";
  const existingNexoraAnn = await prisma.announcement.findFirst({
    where: { title: nexoraAnnTitle },
  });
  const nexoraAnnData = {
    title: nexoraAnnTitle,
    message:
      "Nexora Digital Labs Pvt. Ltd. welcomes the Cloud Engineering & Product Studio teams to our GIFT City Tech Tower workspace. Review the updated studio handbook and GST billing workflows in the portal.",
    priority: "CELEBRATION",
    targetRolesJson: "[]",
    isActive: true,
    createdBy: "Siddharth Desai (CEO, Nexora Labs)",
  };
  if (existingNexoraAnn) {
    await prisma.announcement.update({
      where: { id: existingNexoraAnn.id },
      data: nexoraAnnData,
    });
  } else {
    await prisma.announcement.create({ data: nexoraAnnData });
  }

  // Upsert Nexora Labs Company Asset
  const nexoraAssetTitle = "MacBook Pro 14 M3 — Nexora Studio";
  const existingNexoraAsset = await prisma.hrRecord.findFirst({
    where: {
      module: "ASSETS",
      category: "ASSET",
      title: nexoraAssetTitle,
    },
  });
  const nexoraAssetData = {
    module: "ASSETS",
    category: "ASSET",
    title: nexoraAssetTitle,
    subtitle: "Asset Tag: NX-LAP-001 • Brand New • Nexora Digital Labs Pvt. Ltd.",
    status: "ALLOCATED",
    employeeId: kabirNx?.id || null,
    amount: 169900,
    date: "2026-10-15",
    metaJson: JSON.stringify({
      assetTag: "NX-LAP-001",
      condition: "Brand New",
      category: "Laptop",
      brand: "Apple",
      organizationId: "org_nexora_labs",
      location: "GIFT City Tech Tower, Gandhinagar",
    }),
  };
  if (existingNexoraAsset) {
    await prisma.hrRecord.update({
      where: { id: existingNexoraAsset.id },
      data: nexoraAssetData,
    });
  } else {
    await prisma.hrRecord.create({ data: nexoraAssetData });
  }

  // Upsert Nexora Labs MarkedDay (15 Mar — Founding Day)
  const existingNexoraMarkedDay = await prisma.markedDay.findFirst({
    where: {
      organizationId: "org_nexora_labs",
      title: "Nexora Labs Founding Day",
    },
  });
  const nexoraMarkedDayData = {
    organizationId: "org_nexora_labs",
    date: "2023-03-15",
    monthDay: "03-15",
    originYear: 2023,
    title: "Nexora Labs Founding Day",
    category: "COMPANY_FOUNDING",
    personOrSubLabel: "Incorporation & Studio Anniversary",
    icon: "company-founding",
    notes:
      "Annual celebration marking the founding of Nexora Digital Labs Pvt. Ltd. at GIFT City.",
    isRecurringYearly: true,
    createdBy: "Office Admin",
  };
  if (existingNexoraMarkedDay) {
    await prisma.markedDay.update({
      where: { id: existingNexoraMarkedDay.id },
      data: nexoraMarkedDayData,
    });
  } else {
    await prisma.markedDay.create({ data: nexoraMarkedDayData });
  }

  // Ensure admin@office.com & manager@office.com have access to BOTH default & org_nexora_labs (keeping default active!)
  const dualOrgJson = JSON.stringify(["default", "org_nexora_labs"]);
  await prisma.user.updateMany({
    where: { email: "admin@office.com" },
    data: {
      organizationId: "default",
      allowedOrgIdsJson: dualOrgJson,
    },
  });
  await prisma.user.updateMany({
    where: { email: "manager@office.com" },
    data: {
      organizationId: "default",
      allowedOrgIdsJson: dualOrgJson,
    },
  });

  // 8. Seed November 2026 Attendance Records & Oct Payroll for new staff
  const allActiveEmployees = await prisma.employee.findMany({
    where: { isActive: true },
  });
  const holidayDates = new Set(
    (await prisma.holiday.findMany({ select: { date: true } })).map((h) => h.date)
  );

  for (const emp of allActiveEmployees) {
    for (let day = 1; day <= 19; day++) {
      const dateStr = `2026-11-${String(day).padStart(2, "0")}`;
      const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
      if (dow === 0 || holidayDates.has(dateStr)) continue;

      const existingAtt = await prisma.attendanceRecord.findUnique({
        where: { employeeId_date: { employeeId: emp.id, date: dateStr } },
      });
      if (!existingAtt) {
        await prisma.attendanceRecord.create({
          data: {
            employeeId: emp.id,
            date: dateStr,
            status: day === 14 && emp.empCode === "EMP-105" ? "LATE" : "PRESENT",
            checkIn: day === 14 && emp.empCode === "EMP-105" ? "09:42" : "09:05",
            checkOut: day === 19 ? null : "18:15",
            hoursWorked: day === 19 ? null : 9.1,
            overtimeHours: 0,
            isValidated: true,
            markedBy: "System Demo Seed",
          },
        });
      }
    }

    // Ensure Oct 2026 PAID PayrollRecord exists for each active employee
    const existingOctPay = await prisma.payrollRecord.findUnique({
      where: { employeeId_month: { employeeId: emp.id, month: "2026-10" } },
    });
    if (!existingOctPay) {
      const totalDeductions =
        (emp.pfDeduction || 0) + (emp.ptDeduction || 0) + (emp.tdsDeduction || 0);
      const netPayable = Math.max(0, (emp.monthlySalary || 30000) - totalDeductions);
      await prisma.payrollRecord.create({
        data: {
          employeeId: emp.id,
          month: "2026-10",
          totalCalendarDays: 31,
          scheduledWorkDays: 26,
          presentDays: 26,
          paidLeaveDays: 0,
          freeLeaveDays: 0,
          unpaidLeaveDays: 0,
          absentDays: 0,
          sandwichExtraDays: 0,
          totalLopDays: 0,
          basicEarned: emp.basicSalary || 15000,
          hraEarned: emp.hraSalary || 9000,
          allowanceEarned: emp.specialAllowance || 6000,
          bonusAmount: 0,
          grossSalary: emp.monthlySalary || 30000,
          lopDeduction: 0,
          pfDeduction: emp.pfDeduction || 0,
          ptDeduction: emp.ptDeduction || 0,
          tdsDeduction: emp.tdsDeduction || 0,
          otherDeduction: 0,
          totalDeductions,
          netPayable,
          deductModeApplied: "JUST_TAKEN",
          status: "PAID",
          paidDate: "2026-10-31",
          remarks: "Monthly salary disbursed via NEFT.",
        },
      });
    }
  }

  // Ensure default Samanvay organization has clean default masthead branding (white wordmark + teal tagline on dark backdrop)
  const existingDefaultPolicy = await prisma.attendancePolicy.findUnique({
    where: { id: "default" },
  });
  const cleanedDefaultPayslipConfig = {
    ...parsePayslipConfig(existingDefaultPolicy?.payslipConfigJson),
    logoSource: "ORGANIZATION" as const,
    customLogoUrl: null,
    sidebarTitleSource: "BRAND_NAME" as const,
    showSidebarTagline: true,
    faviconSource: "LOGO" as const,
    customFaviconUrl: null,
    brandNameColor: DEFAULT_BRAND_NAME_COLOR,
    companyNameColor: DEFAULT_COMPANY_NAME_COLOR,
    taglineColor: DEFAULT_TAGLINE_COLOR,
  };
  await prisma.attendancePolicy.upsert({
    where: { id: "default" },
    update: {
      brandName: "Samanvay",
      companyName: "Samanvay Unified Operations",
      companyTagline: "UNIFIED OPERATIONS PORTAL",
      companyLogo: null,
      payslipConfigJson: JSON.stringify(cleanedDefaultPayslipConfig),
    },
    create: {
      id: "default",
      isDefault: true,
      isActive: true,
      brandName: "Samanvay",
      companyName: "Samanvay Unified Operations",
      companyTagline: "UNIFIED OPERATIONS PORTAL",
      companyAddress: "2nd Floor, Corporate Tech Park, Mumbai - 400001",
      companyLogo: null,
      companyEmail: "hr@samanvay.in",
      companyPhone: "+91 22 4000 8800",
      companyWebsite: "https://samanvay.in",
      companyTaxId: "GSTIN: 27AABCO1234F1Z5 • TAN: MUMO12345B",
      workingDays: "1,2,3,4,5,6",
      weeklyWorkingHours: 48,
      salaryDivisorMode: "WORKING_DAYS",
      payslipConfigJson: JSON.stringify(cleanedDefaultPayslipConfig),
    },
  });

  // Ensure Demo Control & Secret Repo Share metadata are initialized before snapshot export
  const demoMetaJson = JSON.stringify({
    enabled: true,
    pausedMessage:
      "This live demo is currently paused by the owner. Please check back when demo access is turned ON.",
    repoShareEnabled: true,
    repoShareIncludeCode: true,
    repoShareSeed: "samanvay-share-v1",
    updatedBy: "@parag-suthar94-dev",
    updatedAt: new Date().toISOString(),
  });
  const existingDemoRec = await prisma.hrRecord.findFirst({
    where: { module: "SYSTEM", category: "DEMO_ACCESS_CONTROL" },
    orderBy: { createdAt: "asc" },
  });
  if (existingDemoRec) {
    await prisma.hrRecord.update({
      where: { id: existingDemoRec.id },
      data: {
        status: "ACTIVE",
        subtitle: "Demo Live",
        metaJson: demoMetaJson,
      },
    });
  } else {
    await prisma.hrRecord.create({
      data: {
        module: "SYSTEM",
        category: "DEMO_ACCESS_CONTROL",
        title: "Live Demo Access Control",
        subtitle: "Demo Live",
        status: "ACTIVE",
        metaJson: demoMetaJson,
      },
    });
  }

  console.log("Rich demo seed complete!");
}

main()
  .catch((err) => {
    console.error("seed-rich-demo failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
