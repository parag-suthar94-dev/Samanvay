import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_BRAND_NAME_COLOR,
  DEFAULT_COMPANY_NAME_COLOR,
  DEFAULT_TAGLINE_COLOR,
  parsePayslipConfig,
} from "../src/lib/payslip-config";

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

  // 2. Enrich existing EMP-101..EMP-106 under Samanvay default organization + add Sibyll Software staff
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

  const sibyllOrg = await prisma.attendancePolicy.findFirst({
    where: { brandName: { contains: "Sibyll" } },
  });
  const sibyllOrgId = sibyllOrg?.id || "org_mwh9ftno_mmugit";
  const sibyllCompanyName =
    sibyllOrg?.companyName || "Sibyll Software (OPC) Private Limited";

  const sibyllStaff = [
    {
      empCode: "EMP-201",
      firstName: "Kabir",
      lastName: "Deshmukh",
      name: "Kabir Deshmukh",
      email: "kabir@sibyll.in",
      workEmail: "kabir@sibyll.in",
      phone: "+91 98980 77201",
      gender: "Male",
      dob: "1993-11-25",
      joinDate: "2023-07-01",
      department: "Engineering",
      designation: "Lead Product Architect",
      organizationId: sibyllOrgId,
      company: sibyllCompanyName,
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
      email: "meera@sibyll.in",
      workEmail: "meera@sibyll.in",
      phone: "+91 98980 77202",
      gender: "Female",
      dob: "1997-09-14",
      joinDate: "2024-11-15",
      department: "Product Design",
      designation: "Senior UI/UX Designer",
      organizationId: sibyllOrgId,
      company: sibyllCompanyName,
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

  for (const s of sibyllStaff) {
    await prisma.employee.upsert({
      where: { empCode: s.empCode },
      update: {
        organizationId: s.organizationId,
        company: s.company,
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
        {
          organizationId: sibyllOrgId,
          date: "2021-11-16",
          monthDay: "11-16",
          originYear: 2021,
          title: "Sibyll Software Founding Day",
          category: "COMPANY_FOUNDING",
          personOrSubLabel: "Sibyll Incorporation Anniversary",
          icon: "company-founding",
          notes: "Founding anniversary of Sibyll Software (OPC) Private Limited.",
          isRecurringYearly: true,
          createdBy: "Office Admin",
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
