import { prisma } from "@/lib/prisma";

let hrSeededCheck = false;
let hrSeedInFlight: Promise<void> | null = null;

// Idempotent insert: never create a second row with same module+category+title+employee+date.
async function createHrRecordOnce(data: {
  module: string;
  category: string;
  title: string;
  employeeId?: string | null;
  date?: string | null;
  [k: string]: unknown;
}) {
  const exists = await prisma.hrRecord.findFirst({
    where: {
      module: data.module,
      category: data.category,
      title: data.title,
      employeeId: data.employeeId ?? null,
      date: data.date ?? null,
    },
    select: { id: true },
  });
  if (exists) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await prisma.hrRecord.create({ data: data as any });
}

export async function ensureHrRecordsSeeded() {
  if (hrSeededCheck) return;
  // Serialize concurrent callers so parallel requests cannot double-seed.
  if (!hrSeedInFlight) {
    hrSeedInFlight = runHrSeed().finally(() => {
      hrSeedInFlight = null;
    });
  }
  return hrSeedInFlight;
}

async function runHrSeed() {
  if (hrSeededCheck) return;
  try {
    const count = await prisma.hrRecord.count();
    if (count > 0) {
      await ensureHorillaSubModuleSeeds();
      hrSeededCheck = true;
      return;
    }

    const emps = await prisma.employee.findMany({ orderBy: { empCode: "asc" } });
    const emp0 = emps[0];
    const emp1 = emps[1] || emp0;
    const emp2 = emps[2] || emp0;
    const emp3 = emps[3] || emp0;

    // Set reporting hierarchy for Organization Chart if not set
    if (emp0 && emps.length >= 4 && !emp1?.managerId) {
      await prisma.employee.update({
        where: { id: emp1.id },
        data: { managerId: emp0.id, shiftName: "General Shift (09:00 - 18:00)" },
      });
      await prisma.employee.update({
        where: { id: emp2.id },
        data: { managerId: emp0.id, shiftName: "Morning Shift (08:30 - 17:30)" },
      });
      await prisma.employee.update({
        where: { id: emp3.id },
        data: { managerId: emp1.id, shiftName: "General Shift (09:00 - 18:00)" },
      });
      for (let i = 4; i < emps.length; i++) {
        await prisma.employee.update({
          where: { id: emps[i].id },
          data: { managerId: emp1.id },
        });
      }
    }

    const year = new Date().getFullYear();

    const seedEntries = [
      // EMPLOYEE -> WORK_SCHEDULE
      {
        module: "EMPLOYEE",
        category: "WORK_SCHEDULE",
        title: "General Shift (09:00 - 18:00)",
        subtitle: "Mon–Sat • 8.5 hrs + 30m break",
        status: "ACTIVE",
        metaJson: JSON.stringify({ startTime: "09:00", endTime: "18:00", graceMins: 15, breakMins: 30 }),
      },
      {
        module: "EMPLOYEE",
        category: "WORK_SCHEDULE",
        title: "Morning Shift (08:30 - 17:30)",
        subtitle: "Mon–Sat • Facility & Print Team",
        status: "ACTIVE",
        metaJson: JSON.stringify({ startTime: "08:30", endTime: "17:30", graceMins: 10, breakMins: 30 }),
      },
      {
        module: "EMPLOYEE",
        category: "WORK_SCHEDULE",
        title: "Flexible Hybrid Shift (10:00 - 19:00)",
        subtitle: "Mon–Fri • Design & IT Team",
        status: "ACTIVE",
        metaJson: JSON.stringify({ startTime: "10:00", endTime: "19:00", graceMins: 20, breakMins: 45 }),
      },

      // EMPLOYEE -> REQUEST
      {
        module: "EMPLOYEE",
        category: "REQUEST",
        title: "Address Proof & Employment Verification Letter",
        subtitle: "Bank loan documentation",
        status: "PENDING",
        employeeId: emp2?.id || null,
        date: `${year}-11-10`,
        metaJson: JSON.stringify({ requestType: "HR Letter", priority: "Medium" }),
      },
      {
        module: "EMPLOYEE",
        category: "REQUEST",
        title: "Shift Change to Flexible Hybrid (10:00 - 19:00)",
        subtitle: "Commute timing adjustment",
        status: "APPROVED",
        employeeId: emp3?.id || null,
        date: `${year}-11-05`,
        metaJson: JSON.stringify({ requestType: "Shift Change", priority: "Low" }),
      },

      // EMPLOYEE -> DISCIPLINE
      {
        module: "EMPLOYEE",
        category: "DISCIPLINE",
        title: "Workplace Attendance & Punctuality Policy v2.1",
        subtitle: "3 late arrivals (>15 mins) = 0.5 day LOP review",
        status: "PUBLISHED",
        date: `${year}-01-01`,
        metaJson: JSON.stringify({ recordType: "Company Policy", severity: "Info" }),
      },
      {
        module: "EMPLOYEE",
        category: "DISCIPLINE",
        title: "Verbal Punctuality Advisory",
        subtitle: "Late check-in counseling note",
        status: "CLOSED",
        employeeId: emp2?.id || null,
        date: `${year}-11-06`,
        metaJson: JSON.stringify({ recordType: "Advisory Note", severity: "Low" }),
      },

      // ATTENDANCE -> COMP_OFF
      {
        module: "ATTENDANCE",
        category: "COMP_OFF",
        title: "Diwali Setup Weekend Support",
        subtitle: "Worked on Sunday for office inventory audit (+1 Free Leave)",
        status: "APPROVED",
        employeeId: emp0?.id || null,
        amount: 1,
        date: `${year}-11-08`,
        metaJson: JSON.stringify({ workedHours: 8, creditDays: 1 }),
      },
      {
        module: "ATTENDANCE",
        category: "COMP_OFF",
        title: "Server Maintenance Overtime",
        subtitle: "Sunday emergency print & network maintenance",
        status: "PENDING",
        employeeId: emp2?.id || null,
        amount: 1,
        date: `${year}-11-11`,
        metaJson: JSON.stringify({ workedHours: 7.5, creditDays: 1 }),
      },

      // ATTENDANCE -> TIME_POLICY
      {
        module: "ATTENDANCE",
        category: "TIME_POLICY",
        title: "Standard Late Arrival & Early Departure Rule",
        subtitle: "Grace: 15 mins after 09:00 • Early out before 17:45 flagged",
        status: "ACTIVE",
        metaJson: JSON.stringify({ shiftStart: "09:00", graceMins: 15, shiftEnd: "18:00", earlyOutThreshold: "17:45", minHalfDayHours: 4.5 }),
      },

      // PAYROLL -> LOAN_ADVANCE
      {
        module: "PAYROLL",
        category: "LOAN_ADVANCE",
        title: "Festival Salary Advance",
        subtitle: "₹15,000 advance • ₹5,000/mo EMI deduction (3 months)",
        status: "ACTIVE",
        employeeId: emp2?.id || null,
        amount: 15000,
        date: `${year}-10-25`,
        metaJson: JSON.stringify({ emiAmount: 5000, balanceRemaining: 10000, installments: 3 }),
      },
      {
        module: "PAYROLL",
        category: "LOAN_ADVANCE",
        title: "Emergency Medical Advance",
        subtitle: "₹10,000 interest-free advance • ₹2,500/mo EMI",
        status: "PENDING",
        employeeId: emp3?.id || null,
        amount: 10000,
        date: `${year}-11-10`,
        metaJson: JSON.stringify({ emiAmount: 2500, balanceRemaining: 10000, installments: 4 }),
      },

      // PAYROLL -> REIMBURSEMENT
      {
        module: "PAYROLL",
        category: "REIMBURSEMENT",
        title: "Client Visit Cab & Travel Reimbursement",
        subtitle: "Receipts verified for Nov week 1",
        status: "APPROVED",
        employeeId: emp0?.id || null,
        amount: 2450,
        date: `${year}-11-07`,
        metaJson: JSON.stringify({ claimType: "Travel Reimbursement", billRef: "TRV-882" }),
      },
      {
        module: "PAYROLL",
        category: "REIMBURSEMENT",
        title: "Earned Leave Encashment (4 Days)",
        subtitle: "Annual unused Paid Leave encashment request",
        status: "PENDING",
        employeeId: emp1?.id || null,
        amount: 6400,
        date: `${year}-11-11`,
        metaJson: JSON.stringify({ claimType: "Leave Encashment", daysEncashed: 4 }),
      },

      // PAYROLL -> CONTRACT
      {
        module: "PAYROLL",
        category: "CONTRACT",
        title: "Full-Time Permanent Employment Contract",
        subtitle: "Notice Period: 30 Days • Probation Completed",
        status: "ACTIVE",
        employeeId: emp0?.id || null,
        amount: 624000,
        date: "2024-03-15",
        endDate: "2027-03-14",
        metaJson: JSON.stringify({ contractType: "Permanent", annualCtc: 624000, noticeDays: 30 }),
      },
      {
        module: "PAYROLL",
        category: "CONTRACT",
        title: "Full-Time Permanent Employment Contract",
        subtitle: "Notice Period: 30 Days • Senior Accountant",
        status: "ACTIVE",
        employeeId: emp1?.id || null,
        amount: 576000,
        date: "2024-06-01",
        endDate: "2027-05-31",
        metaJson: JSON.stringify({ contractType: "Permanent", annualCtc: 576000, noticeDays: 30 }),
      },

      // HOLIDAY_POLICY -> LEAVE_ALLOCATION
      {
        module: "HOLIDAY_POLICY",
        category: "LEAVE_ALLOCATION",
        title: "Special Yearly Free Leave Top-Up (+2 Days)",
        subtitle: "Awarded for zero-absence Q3 performance",
        status: "PENDING",
        employeeId: emp1?.id || null,
        amount: 2,
        date: `${year}-11-09`,
        metaJson: JSON.stringify({ leaveBucket: "FREE", daysRequested: 2 }),
      },

      // HOLIDAY_POLICY -> RESTRICTED_PERIOD
      {
        module: "HOLIDAY_POLICY",
        category: "RESTRICTED_PERIOD",
        title: "Financial Year-End Audit & Closing Freeze",
        subtitle: "Casual/Free leaves restricted for Accounts & Ops",
        status: "ACTIVE",
        date: `${year}-03-25`,
        endDate: `${year}-03-31`,
        metaJson: JSON.stringify({ department: "Accounts & Operations", allowEmergencySick: true }),
      },
      {
        module: "HOLIDAY_POLICY",
        category: "RESTRICTED_PERIOD",
        title: "Annual Stock Audit Week",
        subtitle: "Minimum 85% floor staffing mandatory",
        status: "ACTIVE",
        date: `${year}-12-26`,
        endDate: `${year}-12-30`,
        metaJson: JSON.stringify({ department: "All Departments", allowEmergencySick: true }),
      },

      // TAX -> TAX_SLAB
      {
        module: "TAX",
        category: "TAX_SLAB",
        title: "New Tax Regime — ₹0 to ₹4,00,000",
        subtitle: "Standard Deduction ₹75,000 applicable • Tax Rate: 0%",
        status: "NEW_REGIME",
        amount: 0,
        metaJson: JSON.stringify({ minIncome: 0, maxIncome: 400000, ratePct: 0, regime: "New Regime" }),
      },
      {
        module: "TAX",
        category: "TAX_SLAB",
        title: "New Tax Regime — ₹4,00,001 to ₹8,00,000",
        subtitle: "Section 87A Rebate available up to ₹12L • Tax Rate: 5%",
        status: "NEW_REGIME",
        amount: 5,
        metaJson: JSON.stringify({ minIncome: 400001, maxIncome: 800000, ratePct: 5, regime: "New Regime" }),
      },
      {
        module: "TAX",
        category: "TAX_SLAB",
        title: "New Tax Regime — ₹8,00,001 to ₹12,00,000",
        subtitle: "Tax Rate: 10% (+ 4% Health & Education Cess)",
        status: "NEW_REGIME",
        amount: 10,
        metaJson: JSON.stringify({ minIncome: 800001, maxIncome: 1200000, ratePct: 10, regime: "New Regime" }),
      },
      {
        module: "TAX",
        category: "TAX_SLAB",
        title: "Old Tax Regime — ₹5,00,001 to ₹10,00,000",
        subtitle: "80C / HRA exemptions allowed • Tax Rate: 20%",
        status: "OLD_REGIME",
        amount: 20,
        metaJson: JSON.stringify({ minIncome: 500001, maxIncome: 1000000, ratePct: 20, regime: "Old Regime" }),
      },

      // TAX -> TDS_ENTRY
      {
        module: "TAX",
        category: "TDS_ENTRY",
        title: "Monthly Salary TDS Deduction — Q3",
        subtitle: "Section 192B • Challan Verified",
        status: "DEDUCTED",
        employeeId: emp0?.id || null,
        amount: 1250,
        date: `${year}-11-01`,
        metaJson: JSON.stringify({ pan: emp0?.panNumber || "ABCDE1234F", regime: "New Regime", quarter: "Q3" }),
      },

      // RECRUITMENT -> JOB_OPENING
      {
        module: "RECRUITMENT",
        category: "JOB_OPENING",
        title: "Inventory & Procurement Executive",
        subtitle: "Operations • Full-Time • On-site • 2 Positions",
        status: "OPEN",
        amount: 2,
        date: `${year}-11-01`,
        metaJson: JSON.stringify({ department: "Operations", ctcRange: "₹3.6L – ₹4.8L", openings: 2, hiringManager: "Aarav Mehta" }),
      },
      {
        module: "RECRUITMENT",
        category: "JOB_OPENING",
        title: "Junior HR & Payroll Coordinator",
        subtitle: "HR & Admin • Full-Time • On-site • 1 Position",
        status: "OPEN",
        amount: 1,
        date: `${year}-11-04`,
        metaJson: JSON.stringify({ department: "HR & Admin", ctcRange: "₹3.2L – ₹4.2L", openings: 1, hiringManager: "Sneha Kulkarni" }),
      },

      // RECRUITMENT -> CANDIDATE (Pipeline stages: APPLIED, SCREENING, INTERVIEW, OFFER, HIRED)
      {
        module: "RECRUITMENT",
        category: "CANDIDATE",
        title: "Karan Malhotra",
        subtitle: "Inventory & Procurement Executive • 3 yrs exp • karan.m@email.com",
        status: "INTERVIEW",
        date: `${year}-11-06`,
        metaJson: JSON.stringify({ role: "Inventory & Procurement Executive", phone: "+91 98201 11223", rating: "4.5/5", source: "LinkedIn" }),
      },
      {
        module: "RECRUITMENT",
        category: "CANDIDATE",
        title: "Meera Joshi",
        subtitle: "Junior HR & Payroll Coordinator • 2 yrs exp • meera.j@email.com",
        status: "OFFER",
        date: `${year}-11-03`,
        metaJson: JSON.stringify({ role: "Junior HR & Payroll Coordinator", phone: "+91 98201 44556", rating: "4.8/5", source: "Referral" }),
      },
      {
        module: "RECRUITMENT",
        category: "CANDIDATE",
        title: "Siddharth Rao",
        subtitle: "Inventory & Procurement Executive • 1.5 yrs exp • sid.rao@email.com",
        status: "SCREENING",
        date: `${year}-11-10`,
        metaJson: JSON.stringify({ role: "Inventory & Procurement Executive", phone: "+91 98201 77889", rating: "4.0/5", source: "Naukri" }),
      },

      // RECRUITMENT -> INTERVIEW
      {
        module: "RECRUITMENT",
        category: "INTERVIEW",
        title: "Technical Round — Karan Malhotra",
        subtitle: "Panel: Aarav Mehta • Stock & Vendor Negotiation Round",
        status: "SCHEDULED",
        date: `${year}-11-14`,
        metaJson: JSON.stringify({ time: "11:30 AM", mode: "In-Person", candidate: "Karan Malhotra" }),
      },

      // RECRUITMENT -> SURVEY
      {
        module: "RECRUITMENT",
        category: "SURVEY",
        title: "Pre-Interview Culture & Shift Readiness Form",
        subtitle: "8 Questions • Sent automatically at Screening stage",
        status: "ACTIVE",
        amount: 14,
        metaJson: JSON.stringify({ responsesCount: 14, avgScore: "86%" }),
      },

      // RECRUITMENT -> TALENT_POOL
      {
        module: "RECRUITMENT",
        category: "TALENT_POOL",
        title: "Neha Gupta — Senior Graphic & Print Specialist",
        subtitle: "Strong portfolio • Keep warm for Q1 expansion",
        status: "SHORTLISTED",
        date: `${year}-10-18`,
        metaJson: JSON.stringify({ email: "neha.design@email.com", skills: "Print Production, Packaging, Adobe CC" }),
      },

      // ONBOARDING -> ONBOARDING_CANDIDATE & ONBOARDING_TASK
      {
        module: "ONBOARDING",
        category: "ONBOARDING_CANDIDATE",
        title: "Meera Joshi — Junior HR & Payroll Coordinator",
        subtitle: "Joining Date: 2026-11-20 • Docs Verified (80% Complete)",
        status: "IN_PROGRESS",
        amount: 80,
        date: `${year}-11-20`,
        metaJson: JSON.stringify({ department: "HR & Admin", buddy: "Sneha Kulkarni", progressPct: 80 }),
      },
      {
        module: "ONBOARDING",
        category: "ONBOARDING_TASK",
        title: "Collect Aadhaar, PAN, Bank Cancelled Cheque & Signed Offer",
        subtitle: "Assigned to: HR Team • Candidate: Meera Joshi",
        status: "COMPLETED",
        date: `${year}-11-12`,
        metaJson: JSON.stringify({ assignee: "Sneha Kulkarni", candidate: "Meera Joshi" }),
      },
      {
        module: "ONBOARDING",
        category: "ONBOARDING_TASK",
        title: "Issue Laptop, Official Email & Biometric Access Card",
        subtitle: "Assigned to: IT & Systems • Candidate: Meera Joshi",
        status: "PENDING",
        date: `${year}-11-19`,
        metaJson: JSON.stringify({ assignee: "Rohan Verma", candidate: "Meera Joshi" }),
      },

      // OFFBOARDING -> EXIT_PROCESS
      {
        module: "OFFBOARDING",
        category: "EXIT_PROCESS",
        title: "Exit Clearance & FnF — Former Intern (Dev Patel)",
        subtitle: "Last Working Day: 2026-11-25 • IT Asset & Pantry Clearance Pending",
        status: "NOTICE_PERIOD",
        date: `${year}-11-25`,
        amount: 18500,
        metaJson: JSON.stringify({ exitReason: "Higher Studies", assetCleared: false, fnfStatus: "Pending Calculation" }),
      },

      // ASSETS -> ASSET_BATCH, ASSET, ASSET_ALLOCATION, ASSET_HISTORY
      {
        module: "ASSETS",
        category: "ASSET_BATCH",
        title: "Batch #AST-2026-01 — Apple MacBook Air M3 Laptops",
        subtitle: "5 Units • Purchased from Unicorn Apple Corporate • 3 Yr AppleCare",
        status: "ACTIVE",
        amount: 5,
        date: `${year}-04-10`,
        metaJson: JSON.stringify({ vendor: "Unicorn Enterprise", unitCost: 104000, totalUnits: 5 }),
      },
      {
        module: "ASSETS",
        category: "ASSET",
        title: "MacBook Air M3 (Serial: C02X9182Q6L4)",
        subtitle: "Asset Tag: LAP-001 • Batch #AST-2026-01",
        status: "ALLOCATED",
        employeeId: emp0?.id || null,
        amount: 104000,
        date: `${year}-04-12`,
        metaJson: JSON.stringify({ assetTag: "LAP-001", condition: "Excellent", category: "Laptop" }),
      },
      {
        module: "ASSETS",
        category: "ASSET",
        title: "Dell 27-inch 4K IPS Monitor (Tag: MON-004)",
        subtitle: "Design & Print Workstation Display",
        status: "AVAILABLE",
        amount: 28500,
        date: `${year}-05-18`,
        metaJson: JSON.stringify({ assetTag: "MON-004", condition: "Good", category: "Monitor" }),
      },
      {
        module: "ASSETS",
        category: "ASSET_ALLOCATION",
        title: "Request for Secondary 27-inch Monitor (MON-004)",
        subtitle: "Needed for print proof color calibration",
        status: "PENDING",
        employeeId: emps[5]?.id || emp1?.id || null,
        date: `${year}-11-11`,
        metaJson: JSON.stringify({ assetTag: "MON-004", requestType: "New Allocation" }),
      },
      {
        module: "ASSETS",
        category: "ASSET_HISTORY",
        title: "Allocated MacBook Air M3 (LAP-001)",
        subtitle: "Handed over in working condition with charger",
        status: "ASSIGNED",
        employeeId: emp0?.id || null,
        date: `${year}-04-12`,
        metaJson: JSON.stringify({ assetTag: "LAP-001", action: "Issued to Employee" }),
      },
    ];

    for (const entry of seedEntries) {
      await createHrRecordOnce(entry);
    }

    await ensureHorillaSubModuleSeeds();
    hrSeededCheck = true;
  } catch (err) {
    console.error("HR Seed warning:", err);
  }
}

async function ensureHorillaSubModuleSeeds() {
  try {
    const existingShiftReq = await prisma.hrRecord.count({
      where: { category: "SHIFT_REQUEST" },
    });
    if (existingShiftReq > 0) return;

    const emps = await prisma.employee.findMany({ orderBy: { empCode: "asc" } });
    const emp0 = emps[0];
    const emp1 = emps[1] || emp0;
    const emp2 = emps[2] || emp0;
    const emp3 = emps[3] || emp0;
    const year = new Date().getFullYear();

    const extraSeeds = [
      // EMPLOYEE -> Horilla Requests sub-tabs
      {
        module: "EMPLOYEE",
        category: "SHIFT_REQUEST",
        title: "Morning Shift (08:30 - 17:30)",
        subtitle: "Requested permanent shift switch for warehouse receiving",
        status: "PENDING",
        employeeId: emp2?.id || null,
        date: `${year}-11-12`,
        metaJson: JSON.stringify({ previousShift: "General Shift (09:00 - 18:00)" }),
      },
      {
        module: "EMPLOYEE",
        category: "SHIFT_ALLOCATION",
        title: "Flexible Hybrid Shift (10:00 - 19:00)",
        subtitle: "Allocated for Q4 design sprint",
        status: "APPROVED",
        employeeId: emp3?.id || null,
        date: `${year}-11-01`,
        endDate: `${year}-12-31`,
        metaJson: JSON.stringify({ allocatedBy: "Admin" }),
      },
      {
        module: "EMPLOYEE",
        category: "WORK_TYPE_REQUEST",
        title: "Hybrid",
        subtitle: "2 days remote / 3 days on-site request",
        status: "PENDING",
        employeeId: emp1?.id || null,
        date: `${year}-11-11`,
        metaJson: JSON.stringify({ currentWorkType: "On-Site" }),
      },
      {
        module: "EMPLOYEE",
        category: "DOCUMENT_REQUEST",
        title: "PAN Card & Updated Address Proof KYC",
        subtitle: "Requested by HR for annual Form 16 verification",
        status: "PENDING",
        employeeId: emp2?.id || null,
        date: `${year}-11-10`,
        metaJson: JSON.stringify({ format: "PDF / Image", mandatory: true }),
      },

      // EMPLOYEE -> Horilla Work Schedules sub-tabs
      {
        module: "EMPLOYEE",
        category: "ROTATING_SHIFT",
        title: "Weekly Morning ↔ General Rotation",
        subtitle: "Rotates every Monday • Morning Shift → General Shift",
        status: "ACTIVE",
        employeeId: emp2?.id || null,
        date: `${year}-11-01`,
        metaJson: JSON.stringify({ cycle: "Weekly", shifts: ["Morning", "General"] }),
      },
      {
        module: "EMPLOYEE",
        category: "ROTATING_WORK_TYPE",
        title: "Bi-Weekly On-Site ↔ Hybrid Rotation",
        subtitle: "Rotates every 14 days for Accounts & Audit staff",
        status: "ACTIVE",
        employeeId: emp1?.id || null,
        date: `${year}-11-01`,
        metaJson: JSON.stringify({ cycle: "Bi-Weekly" }),
      },

      // EMPLOYEE -> Horilla Policies & Discipline sub-tabs
      {
        module: "EMPLOYEE",
        category: "POLICY_FAQ",
        title: "How does Sandwich Leave vs Just-Taken Leave work?",
        subtitle: "Under Just-Taken mode weekly offs are excluded; under Sandwich mode bridged Sundays/holidays are counted.",
        status: "PUBLISHED",
        date: `${year}-01-15`,
        metaJson: JSON.stringify({ topic: "Leave Policy" }),
      },
      {
        module: "EMPLOYEE",
        category: "POLICY_FAQ",
        title: "How are monthly Free Leaves credited and capped?",
        subtitle: "Each employee gets their per-employee Yearly Free Leave quota with optional monthly usage cap.",
        status: "PUBLISHED",
        date: `${year}-01-15`,
        metaJson: JSON.stringify({ topic: "Attendance & Payroll" }),
      },
      {
        module: "EMPLOYEE",
        category: "PENALTY",
        title: "Late Check-In Penalty (4th Unexcused Late)",
        subtitle: "0.5 day LOP penalty advisory",
        status: "ACTIVE",
        employeeId: emp2?.id || null,
        amount: 500,
        date: `${year}-11-08`,
        metaJson: JSON.stringify({ penaltyType: "Late Arrival" }),
      },

      // ATTENDANCE -> Validation Condition
      {
        module: "ATTENDANCE",
        category: "VALIDATION_CONDITION",
        title: "Auto-Validate & Overtime Eligibility Threshold",
        subtitle: "Minimum 8.5h for full day • OT counted after 9.0h worked",
        status: "ACTIVE",
        amount: 8.5,
        metaJson: JSON.stringify({ autoValidateHours: 8.5, minOtHours: 0.5 }),
      },

      // PAYROLL -> Sub-tabs (Salary Advance, Fine, Leave Encashment, Allowances, Deductions)
      {
        module: "PAYROLL",
        category: "SALARY_ADVANCE",
        title: "Mid-Month Salary Advance",
        subtitle: "Deductible in current month payroll run",
        status: "APPROVED",
        employeeId: emp3?.id || null,
        amount: 5000,
        date: `${year}-11-10`,
        metaJson: JSON.stringify({ settlement: "Single Deduction" }),
      },
      {
        module: "PAYROLL",
        category: "FINE_DEDUCTION",
        title: "Lost Access Card Replacement Fee",
        subtitle: "One-time recovery in payroll",
        status: "ACTIVE",
        employeeId: emp2?.id || null,
        amount: 350,
        date: `${year}-11-05`,
        metaJson: JSON.stringify({ reason: "ID Card Re-issue" }),
      },
      {
        module: "PAYROLL",
        category: "LEAVE_ENCASHMENT",
        title: "Annual Earned Leave Encashment (5 Days)",
        subtitle: "Encashed from unused Paid Leave balance",
        status: "PENDING",
        employeeId: emp0?.id || null,
        amount: 8660,
        date: `${year}-11-11`,
        metaJson: JSON.stringify({ days: 5 }),
      },
      {
        module: "PAYROLL",
        category: "BONUS_ENCASHMENT",
        title: "Diwali Performance & Attendance Bonus",
        subtitle: "100% Q3 attendance reward",
        status: "APPROVED",
        employeeId: emp1?.id || null,
        amount: 4000,
        date: `${year}-11-01`,
        metaJson: JSON.stringify({ bonusType: "Festival Bonus" }),
      },
      {
        module: "PAYROLL",
        category: "PAYROLL_ALLOWANCE",
        title: "House Rent Allowance (HRA)",
        subtitle: "40%–50% of Basic Salary • Tax-exempt under Old Regime",
        status: "ACTIVE",
        amount: 40,
        metaJson: JSON.stringify({ calcType: "Percentage of Basic", taxable: "Partially Exempt" }),
      },
      {
        module: "PAYROLL",
        category: "PAYROLL_ALLOWANCE",
        title: "Special & Conveyance Allowance",
        subtitle: "Fixed monthly balancing CTC component • Fully Taxable",
        status: "ACTIVE",
        amount: 6000,
        metaJson: JSON.stringify({ calcType: "Fixed Monthly", taxable: "Taxable" }),
      },
      {
        module: "PAYROLL",
        category: "PAYROLL_DEDUCTION",
        title: "Provident Fund (EPF — Employee 12%)",
        subtitle: "12% of Basic Salary (capped at ₹1,800 statutory ceiling)",
        status: "ACTIVE",
        amount: 1800,
        metaJson: JSON.stringify({ statutory: true }),
      },
      {
        module: "PAYROLL",
        category: "PAYROLL_DEDUCTION",
        title: "Professional Tax (PT — State Slab)",
        subtitle: "₹200/month statutory state deduction",
        status: "ACTIVE",
        amount: 200,
        metaJson: JSON.stringify({ statutory: true }),
      },

      // SALARY_SLIP -> Payslip Batches
      {
        module: "SALARY_SLIP",
        category: "PAYSLIP_BATCH",
        title: `November ${year} — Full-Time Staff Payslip Batch`,
        subtitle: `${emps.length} Employees • Cycle: 01 Nov – 30 Nov ${year}`,
        status: "ACTIVE",
        amount: emps.length,
        date: `${year}-11-01`,
        endDate: `${year}-11-30`,
        metaJson: JSON.stringify({ month: `${year}-11` }),
      },

      // RECRUITMENT -> Rejection Reasons & Skill Zones
      {
        module: "RECRUITMENT",
        category: "REJECTION_REASON",
        title: "Compensation Expectation Mismatch",
        subtitle: "Expected CTC exceeds approved band by >25%",
        status: "ACTIVE",
        metaJson: JSON.stringify({}),
      },
      {
        module: "RECRUITMENT",
        category: "REJECTION_REASON",
        title: "Notice Period Too Long (>60 Days)",
        subtitle: "Immediate / 30-day joiner required for role",
        status: "ACTIVE",
        metaJson: JSON.stringify({}),
      },
      {
        module: "RECRUITMENT",
        category: "SKILL_ZONE",
        title: "Inventory, ERP & Vendor Procurement",
        subtitle: "3 pre-vetted candidates in skill zone",
        status: "ACTIVE",
        amount: 3,
        metaJson: JSON.stringify({ department: "Operations" }),
      },
      {
        module: "RECRUITMENT",
        category: "SKILL_ZONE",
        title: "HR Operations, Payroll & Statutory Compliance",
        subtitle: "2 pre-vetted candidates in skill zone",
        status: "ACTIVE",
        amount: 2,
        metaJson: JSON.stringify({ department: "HR & Admin" }),
      },

      // ASSETS -> Service / Damage Reports
      {
        module: "ASSETS",
        category: "ASSET_SERVICE",
        title: "Battery Calibration Check — MacBook Air (LAP-001)",
        subtitle: "Routine preventive IT health check",
        status: "COMPLETED",
        employeeId: emp0?.id || null,
        amount: 0,
        date: `${year}-10-20`,
        metaJson: JSON.stringify({ assetTag: "LAP-001" }),
      },
    ];

    for (const item of extraSeeds) {
      await createHrRecordOnce(item);
    }

    // Ensure at least 1 unvalidated & 1 overtime attendance record exists for current month so Horilla's tabs showcase real data
    if (emp0 && emp1) {
      const ym = `${year}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
      await prisma.attendanceRecord
        .upsert({
          where: { employeeId_date: { employeeId: emp0.id, date: `${ym}-02` } },
          update: { overtimeHours: 2.0 },
          create: {
            employeeId: emp0.id,
            date: `${ym}-02`,
            status: "PRESENT",
            checkIn: "09:00",
            checkOut: "19:30",
            hoursWorked: 10.5,
            overtimeHours: 2.0,
            isValidated: true,
            notes: "Inventory audit overtime",
            markedBy: "System",
          },
        })
        .catch(() => {});

      await prisma.attendanceRecord
        .upsert({
          where: { employeeId_date: { employeeId: emp1.id, date: `${ym}-03` } },
          update: { isValidated: false },
          create: {
            employeeId: emp1.id,
            date: `${ym}-03`,
            status: "LATE",
            checkIn: "09:35",
            checkOut: "18:20",
            hoursWorked: 8.75,
            overtimeHours: 0.25,
            isValidated: false,
            notes: "Self check-in awaiting HR validation",
            markedBy: "Self Check-In",
          },
        })
        .catch(() => {});
    }
  } catch (err) {
    console.error("Extra Horilla seed warning:", err);
  }
}
