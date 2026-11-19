import { prisma } from "@/lib/prisma";
import {
  buildDeclaredHolidaySet,
  countScheduledWorkingDaysInMonth,
  currentMonthISO,
  parseWorkingDays,
} from "@/lib/utils";
import {
  computeHourlyRate,
  isContractBasedEmployment,
  resolveEffectiveCompensation,
  resolveTdsValues,
} from "@/lib/contract-rules";

export {
  computeHourlyRate,
  isContractBasedEmployment,
  resolveEffectiveCompensation,
  resolveTdsValues,
};

async function resolveCurrentMonthWorkingDays(): Promise<number> {
  const month = currentMonthISO();
  const [y, m] = month.split("-").map(Number);
  const [policy, holidays] = await Promise.all([
    prisma.attendancePolicy.findUnique({ where: { id: "default" } }),
    prisma.holiday.findMany({ where: { date: { startsWith: `${month}-` } } }),
  ]);
  const workingDays = parseWorkingDays(policy?.workingDays);
  const holidaySet = buildDeclaredHolidaySet(holidays);
  return Math.max(
    1,
    countScheduledWorkingDaysInMonth(y, m, workingDays, holidaySet)
  );
}

/**
 * Syncs a Contract-based Employee's compensation & dates into their active PAYROLL -> CONTRACT HrRecord.
 * If the employee/role is NOT on a Contract basis, expires/cleans up any prior auto-synced contract stub
 * so Contract Salary only exists for contract-based personnel.
 */
export async function syncEmployeeToContract(
  emp: {
    id: string;
    name: string;
    employeeType: string;
    jobRole?: string | null;
    workType: string;
    joinDate: string;
    contractEndDate: string | null;
    monthlySalary: number;
    basicSalary: number;
    salaryPerHour: number;
    standardHours: number;
    tdsDeduction?: number;
    tdsMode?: string;
    tdsPercent?: number;
  },
  isContractRole = false
) {
  const onContract = isContractBasedEmployment({
    employeeType: emp.employeeType,
    jobRole: emp.jobRole,
    isContractRole,
  });

  if (!onContract) {
    // Non-contract employees rely strictly on Salary & Tax Deduction (Monthly Breakdown & Statutory Deductions).
    // Mark any prior auto-synced contract record EXPIRED so Contracts only tracks active Contract-based staff.
    await prisma.hrRecord.updateMany({
      where: {
        module: "PAYROLL",
        category: "CONTRACT",
        employeeId: emp.id,
        status: "ACTIVE",
      },
      data: {
        status: "EXPIRED",
        subtitle:
          "Inactive — Switched to Regular Payroll (Salary & Tax Deduction)",
      },
    });
    return;
  }

  const workDaysInMonth = await resolveCurrentMonthWorkingDays();
  const hourly =
    emp.salaryPerHour > 0
      ? emp.salaryPerHour
      : computeHourlyRate(
          emp.monthlySalary,
          emp.standardHours,
          workDaysInMonth
        );
  const annualCtc = Math.round(emp.monthlySalary * 12);
  const resolvedTds = resolveTdsValues({
    monthlyCtc: emp.monthlySalary,
    tdsMode: emp.tdsMode,
    tdsPercent: emp.tdsPercent,
    tdsDeduction: emp.tdsDeduction,
  });

  const metaObj = {
    basicSalary: emp.basicSalary,
    monthlyCtc: emp.monthlySalary,
    salaryPerHour: hourly,
    annualCtc,
    tdsMode: resolvedTds.tdsMode,
    tdsPercent: resolvedTds.tdsPercent,
    tdsDeduction: resolvedTds.tdsDeduction,
    employeeType: emp.employeeType || "Contract",
    workType: emp.workType || "On-Site",
  };

  const tdsSuffix =
    resolvedTds.tdsDeduction > 0
      ? resolvedTds.tdsMode === "PERCENT"
        ? ` • TDS: ₹${resolvedTds.tdsDeduction.toLocaleString("en-IN")} (${resolvedTds.tdsPercent}%)`
        : ` • TDS: ₹${resolvedTds.tdsDeduction.toLocaleString("en-IN")}`
      : "";

  const title = `${emp.employeeType || "Contract"} Employment Contract`;
  const subtitle = `Contract Monthly Fee: ₹${emp.monthlySalary.toLocaleString(
    "en-IN"
  )} • Basic/Retainer: ₹${emp.basicSalary.toLocaleString(
    "en-IN"
  )} • ₹${hourly}/hr${tdsSuffix}`;

  const existingContract = await prisma.hrRecord.findFirst({
    where: {
      module: "PAYROLL",
      category: "CONTRACT",
      employeeId: emp.id,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (existingContract) {
    await prisma.hrRecord.update({
      where: { id: existingContract.id },
      data: {
        title,
        subtitle,
        status: "ACTIVE",
        amount: annualCtc,
        date: emp.joinDate,
        endDate: emp.contractEndDate || null,
        metaJson: JSON.stringify(metaObj),
      },
    });
  } else {
    await prisma.hrRecord.create({
      data: {
        module: "PAYROLL",
        category: "CONTRACT",
        title,
        subtitle,
        status: "ACTIVE",
        employeeId: emp.id,
        amount: annualCtc,
        date: emp.joinDate,
        endDate: emp.contractEndDate || null,
        metaJson: JSON.stringify(metaObj),
      },
    });
  }
}

/**
 * Syncs a PAYROLL -> CONTRACT HrRecord back into the linked Employee's salary & contract fields.
 */
export async function syncContractToEmployee(params: {
  employeeId: string | null;
  meta: Record<string, unknown>;
  amount: number | null;
  date: string | null;
  endDate: string | null;
}) {
  const { employeeId, meta, amount, date, endDate } = params;
  if (!employeeId) return;

  const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!emp) return;

  const nextMonthlyCtc =
    meta.monthlyCtc !== undefined && meta.monthlyCtc !== ""
      ? Math.max(0, Number(meta.monthlyCtc))
      : amount !== null && amount > 0
      ? Math.round(amount / 12)
      : emp.monthlySalary;

  const nextBasic =
    meta.basicSalary !== undefined && meta.basicSalary !== ""
      ? Math.max(0, Number(meta.basicSalary))
      : Math.round(nextMonthlyCtc * 0.5);

  const workDaysInMonth = await resolveCurrentMonthWorkingDays();
  const nextHourly =
    meta.salaryPerHour !== undefined && meta.salaryPerHour !== ""
      ? Math.max(0, Number(meta.salaryPerHour))
      : computeHourlyRate(nextMonthlyCtc, emp.standardHours, workDaysInMonth);

  // Rebalance HRA & Special Allowance if Monthly CTC or Basic Salary changed
  const remainder = Math.max(0, nextMonthlyCtc - nextBasic);
  const nextHra =
    emp.hraSalary <= remainder ? emp.hraSalary : Math.round(remainder * 0.6);
  const nextSpecial = Math.max(0, remainder - nextHra);

  const resolvedTds = resolveTdsValues({
    monthlyCtc: nextMonthlyCtc,
    tdsMode: meta.tdsMode,
    tdsPercent: meta.tdsPercent,
    tdsDeduction: meta.tdsDeduction,
    fallbackMode: emp.tdsMode,
    fallbackPercent: emp.tdsPercent,
    fallbackDeduction: emp.tdsDeduction,
  });

  await prisma.employee.update({
    where: { id: employeeId },
    data: {
      monthlySalary: nextMonthlyCtc,
      basicSalary: nextBasic,
      hraSalary: nextHra,
      specialAllowance: nextSpecial,
      salaryPerHour: nextHourly,
      tdsMode: resolvedTds.tdsMode,
      tdsPercent: resolvedTds.tdsPercent,
      tdsDeduction: resolvedTds.tdsDeduction,
      ...(meta.employeeType
        ? { employeeType: String(meta.employeeType) }
        : {}),
      ...(meta.department ? { department: String(meta.department) } : {}),
      ...(meta.designation ? { designation: String(meta.designation) } : {}),
      ...(meta.jobRole !== undefined
        ? { jobRole: meta.jobRole ? String(meta.jobRole) : null }
        : {}),
      ...(meta.shiftName ? { shiftName: String(meta.shiftName) } : {}),
      ...(meta.workType ? { workType: String(meta.workType) } : {}),
      ...(date ? { joinDate: date } : {}),
      contractEndDate: endDate || null,
    },
  });
}
