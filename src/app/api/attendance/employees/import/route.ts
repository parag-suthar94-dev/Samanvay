import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext, resolveScopedEmployeeIds } from "@/lib/server-access";
import {
  canManageAccessSettings,
  canSeeAllOnModule,
  canWriteAllOnRoute,
  getDefaultDocumentAccess,
  getDefaultRolePermissions,
  getSubItemAccess,
  normalizeDocumentAccess,
  normalizeModuleAccess,
  normalizePolicyAccess,
  normalizeProfileAccess,
} from "@/lib/rbac";
import {
  isContractBasedEmployment,
  resolveEffectiveCompensation,
} from "@/lib/contract-rules";
import { syncEmployeeToContract } from "@/lib/contract-sync";
import { serializeToCsv } from "@/lib/csv-utils";
import {
  ensureOrganizationsLoaded,
  getActiveOrganizationContext,
  resolveOrgAssignment,
} from "@/lib/organization-store";

const EMPLOYEE_CSV_HEADERS = [
  "EmpCode",
  "FirstName",
  "LastName",
  "FullName",
  "Email",
  "Phone",
  "Gender",
  "Department",
  "Designation",
  "JobRole",
  "LinkedRole",
  "WorkType",
  "EmployeeType",
  "ShiftName",
  "Company",
  "WorkLocation",
  "JoinDate",
  "ContractEndDate",
  "StandardHours",
  "MonthlySalary",
  "BasicSalary",
  "HraSalary",
  "SpecialAllowance",
  "PfDeduction",
  "PtDeduction",
  "TdsMode",
  "TdsPercent",
  "TdsDeduction",
  "FreeLeaveQuota",
  "CasualLeaveQuota",
  "SickLeaveQuota",
  "PaidLeaveQuota",
  "BankName",
  "BankAccountNo",
  "IfscCode",
  "BankBranch",
  "PanNumber",
  "Address",
  "City",
  "State",
  "Country",
  "Zip",
  "IsActive",
];

const ROLE_PROFILE_CSV_HEADERS = [
  "RoleCode",
  "Label",
  "Description",
  "IsContractBased",
  "PolicyAccess",
  "ModuleAccessJson",
  "ProfileAccessJson",
  "DocumentAccessJson",
];

function parseBoolFlag(val: unknown, fallback = false): boolean {
  const s = String(val ?? "").trim().toLowerCase();
  if (!s) return fallback;
  return s === "true" || s === "1" || s === "yes" || s === "y" || s === "active";
}

function getField(row: Record<string, string>, keys: string[]): string {
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.trim().toLowerCase().replace(/[^a-z0-9]/g, ""), v);
  }
  for (const key of keys) {
    const direct = row[key];
    if (direct !== undefined) return String(direct).trim();
    const norm = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    const found = lowerMap.get(norm);
    if (found !== undefined) return String(found).trim();
  }
  return "";
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const type = (
    req.nextUrl.searchParams.get("type") || "EMPLOYEES"
  ).toUpperCase();
  const roleFilter = req.nextUrl.searchParams.get("role") || "ALL";
  const format = (
    req.nextUrl.searchParams.get("format") || "json"
  ).toLowerCase();

  if (type === "ROLE_PROFILES") {
    if (!ctx.isFullAccess && !canManageAccessSettings(ctx.role)) {
      return NextResponse.json(
        { error: "Only Admin and Manager can export all role profiles." },
        { status: 403 }
      );
    }

    const roles = await prisma.rolePermission.findMany({
      where:
        roleFilter && roleFilter !== "ALL"
          ? { roleName: roleFilter.toUpperCase() }
          : undefined,
      orderBy: { createdAt: "asc" },
    });

    const rows = roles.map((r) => [
      r.roleName,
      r.label,
      r.description || "",
      r.isContractBased ? "true" : "false",
      normalizePolicyAccess(r.policyAccess, r.roleName),
      JSON.stringify(normalizeModuleAccess(r.moduleAccessJson, r.roleName)),
      JSON.stringify(normalizeProfileAccess(r.profileAccessJson, r.roleName)),
      JSON.stringify(normalizeDocumentAccess(r.documentAccessJson, r.roleName)),
    ]);

    if (format === "csv") {
      const csv = "\uFEFF" + serializeToCsv(ROLE_PROFILE_CSV_HEADERS, rows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="role-profiles-export.csv"',
        },
      });
    }

    return NextResponse.json({
      headers: ROLE_PROFILE_CSV_HEADERS,
      rows,
      count: rows.length,
    });
  }

  // Default: EMPLOYEES
  const empAccess = getSubItemAccess(
    ctx.moduleAccess,
    "employee",
    "employees",
    ctx.role
  );
  if (!ctx.isFullAccess && empAccess === "NONE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const canSeeAllEmps =
    ctx.isFullAccess ||
    canSeeAllOnModule(ctx.moduleAccess, "employee", "employees", ctx.role);
  const empScope = canSeeAllEmps ? await resolveScopedEmployeeIds(ctx) : null;

  const [rawEmployees, users, rolePerms] = await Promise.all([
    prisma.employee.findMany({
      where: !canSeeAllEmps
        ? { id: ctx.selfEmployeeId || "__none__" }
        : empScope && !empScope.isAdmin
        ? { id: { in: Array.from(empScope.allowedOrgEmployeeIds) } }
        : undefined,
      orderBy: [{ empCode: "asc" }, { name: "asc" }],
    }),
    prisma.user.findMany({
      select: { email: true, role: true, employeeId: true },
    }),
    prisma.rolePermission.findMany({
      select: { roleName: true, isContractBased: true },
    }),
  ]);
  const employees = rawEmployees;

  const userByEmpId = new Map<string, string>();
  const userByEmail = new Map<string, string>();
  for (const u of users) {
    if (u.employeeId) userByEmpId.set(u.employeeId, u.role);
    userByEmail.set(u.email.toLowerCase(), u.role);
  }
  const contractRoleSet = new Set(
    rolePerms.filter((r) => r.isContractBased).map((r) => r.roleName)
  );

  const enriched = employees
    .map((e) => {
      const linkedRole =
        userByEmpId.get(e.id) ||
        (e.email ? userByEmail.get(e.email.toLowerCase()) : undefined) ||
        (e.workEmail ? userByEmail.get(e.workEmail.toLowerCase()) : undefined) ||
        "";
      return { emp: e, linkedRole };
    })
    .filter(({ emp, linkedRole }) => {
      if (!roleFilter || roleFilter === "ALL") return true;
      const target = roleFilter.toUpperCase();
      return (
        linkedRole.toUpperCase() === target ||
        (emp.jobRole || "").toUpperCase() === target
      );
    });

  const rows = enriched.map(({ emp: e, linkedRole }) => {
    const isContract = contractRoleSet.has(linkedRole.toUpperCase());
    void isContract;
    return [
      e.empCode,
      e.firstName || e.name.split(/\s+/)[0] || "",
      e.lastName || e.name.split(/\s+/).slice(1).join(" ") || "",
      e.name,
      e.email || "",
      e.phone || "",
      e.gender || "",
      e.department,
      e.designation,
      e.jobRole || "",
      linkedRole,
      e.workType,
      e.employeeType,
      e.shiftName,
      e.company || "",
      e.workLocation || "",
      e.joinDate,
      e.contractEndDate || "",
      e.standardHours,
      e.monthlySalary,
      e.basicSalary,
      e.hraSalary,
      e.specialAllowance,
      e.pfDeduction,
      e.ptDeduction,
      e.tdsMode || "AMOUNT",
      e.tdsPercent ?? 0,
      e.tdsDeduction ?? 0,
      e.freeLeaveQuota,
      e.casualLeaveQuota,
      e.sickLeaveQuota,
      e.paidLeaveQuota,
      e.bankName || "",
      e.bankAccountNo || "",
      e.ifscCode || "",
      e.bankBranch || "",
      e.panNumber || "",
      e.address || "",
      e.city || "",
      e.state || "",
      e.country || "",
      e.zip || "",
      e.isActive ? "true" : "false",
    ];
  });

  if (format === "csv") {
    const csv = "\uFEFF" + serializeToCsv(EMPLOYEE_CSV_HEADERS, rows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="employees-bulk-export.csv"',
      },
    });
  }

  return NextResponse.json({
    headers: EMPLOYEE_CSV_HEADERS,
    rows,
    count: rows.length,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const mode = String(body.mode || "EMPLOYEES").toUpperCase();
    const empAccess = getSubItemAccess(
      ctx.moduleAccess,
      "employee",
      "employees",
      ctx.role
    );
    if (mode === "ROLE_PROFILES") {
      if (!ctx.isFullAccess && !canManageAccessSettings(ctx.role)) {
        return NextResponse.json(
          { error: "Only Admin and Manager can bulk import role profiles." },
          { status: 403 }
        );
      }
    } else if (!ctx.isFullAccess && !canWriteAllOnRoute(empAccess)) {
      return NextResponse.json(
        {
          error:
            "You need Read & Write (All Data) access on Employees to bulk import employee data.",
        },
        { status: 403 }
      );
    }
    const rows: Array<Record<string, string>> = Array.isArray(body.rows)
      ? body.rows
      : [];

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "No CSV rows were provided for import." },
        { status: 400 }
      );
    }

    if (mode === "ROLE_PROFILES") {
      let created = 0;
      let updated = 0;
      const errors: string[] = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const rawCode = getField(r, [
          "RoleCode",
          "RoleName",
          "roleName",
          "Code",
        ]);
        const label = getField(r, ["Label", "DisplayName", "Name"]);
        const roleName = (rawCode || label)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_]/g, "_")
          .replace(/_+/g, "_");

        if (!roleName) {
          errors.push(`Row ${i + 2}: RoleCode or Label is required.`);
          continue;
        }

        const existing = await prisma.rolePermission.findUnique({
          where: { roleName },
        });
        const defaults = getDefaultRolePermissions(roleName);
        const modRaw = getField(r, ["ModuleAccessJson", "ModuleAccess"]);
        const profRaw = getField(r, ["ProfileAccessJson", "ProfileAccess"]);
        const docRaw = getField(r, ["DocumentAccessJson", "DocumentAccess"]);
        const polRaw = getField(r, ["PolicyAccess"]);
        const isContractStr = getField(r, ["IsContractBased", "ContractBased"]);

        const moduleAccess = modRaw
          ? normalizeModuleAccess(modRaw, roleName)
          : existing
          ? normalizeModuleAccess(existing.moduleAccessJson, roleName)
          : defaults.moduleAccess;
        const profileAccess = profRaw
          ? normalizeProfileAccess(profRaw, roleName)
          : existing
          ? normalizeProfileAccess(existing.profileAccessJson, roleName)
          : defaults.profileAccess;
        const documentAccess = docRaw
          ? normalizeDocumentAccess(docRaw, roleName)
          : existing
          ? normalizeDocumentAccess(existing.documentAccessJson, roleName)
          : getDefaultDocumentAccess(roleName);
        const policyAccess = polRaw
          ? normalizePolicyAccess(polRaw, roleName)
          : existing
          ? normalizePolicyAccess(existing.policyAccess, roleName)
          : defaults.policyAccess;
        const isContractBased = isContractStr
          ? parseBoolFlag(isContractStr)
          : existing
          ? existing.isContractBased
          : false;

        if (existing) {
          await prisma.rolePermission.update({
            where: { roleName },
            data: {
              label: label || existing.label,
              description:
                getField(r, ["Description"]) || existing.description,
              isContractBased,
              moduleAccessJson: JSON.stringify(moduleAccess),
              profileAccessJson: JSON.stringify(profileAccess),
              documentAccessJson: JSON.stringify(documentAccess),
              policyAccess,
              updatedBy: ctx.userEmail,
            },
          });
          updated++;
        } else {
          await prisma.rolePermission.create({
            data: {
              roleName,
              label: label || roleName,
              description:
                getField(r, ["Description"]) ||
                `Imported role profile (${roleName})`,
              isSystem: false,
              isContractBased,
              moduleAccessJson: JSON.stringify(moduleAccess),
              profileAccessJson: JSON.stringify(profileAccess),
              documentAccessJson: JSON.stringify(documentAccess),
              policyAccess,
              updatedBy: ctx.userEmail,
            },
          });
          created++;
        }
      }

      return NextResponse.json({
        mode,
        created,
        updated,
        errors,
      });
    }

    // Mode: EMPLOYEES
    const [orgCtx, allPolicies, holidays, rolePerms] = await Promise.all([
      getActiveOrganizationContext({ userId: ctx.userId }),
      ensureOrganizationsLoaded(),
      prisma.holiday.findMany(),
      prisma.rolePermission.findMany(),
    ]);
    const policy = orgCtx.activePolicy;
    void holidays;
    const roleContractMap = new Map(
      rolePerms.map((rp) => [rp.roleName.toUpperCase(), rp.isContractBased])
    );

    let created = 0;
    let updated = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const empCode = getField(r, ["EmpCode", "EmployeeCode", "Code"]);
      const firstName = getField(r, ["FirstName"]);
      const lastName = getField(r, ["LastName"]);
      const fullName =
        getField(r, ["FullName", "Name"]) ||
        [firstName, lastName].filter(Boolean).join(" ").trim();

      if (!empCode || !fullName) {
        errors.push(`Row ${i + 2}: EmpCode and FullName/FirstName are required.`);
        continue;
      }

      const existing = await prisma.employee.findUnique({
        where: { empCode },
      });

      const employeeType =
        getField(r, ["EmployeeType"]) || existing?.employeeType || "Permanent";
      const jobRole = getField(r, ["JobRole"]) || existing?.jobRole || null;
      const linkedRole = getField(r, ["LinkedRole", "Role"]).toUpperCase();
      const isContractRole = linkedRole
        ? Boolean(roleContractMap.get(linkedRole))
        : false;

      const standardHours = Math.max(
        1,
        Number(getField(r, ["StandardHours"]) || existing?.standardHours || 8.5)
      );
      const basicNum = Math.max(
        0,
        Number(getField(r, ["BasicSalary"]) || existing?.basicSalary || 20000)
      );
      const hraNum = Math.max(
        0,
        Number(getField(r, ["HraSalary"]) || existing?.hraSalary || 10000)
      );
      const specialNum = Math.max(
        0,
        Number(
          getField(r, ["SpecialAllowance"]) || existing?.specialAllowance || 5000
        )
      );
      const rawMonthlyNum = Math.max(
        0,
        Number(
          getField(r, ["MonthlySalary", "MonthlyCTC"]) ||
            existing?.monthlySalary ||
            basicNum + hraNum + specialNum
        )
      );

      const isContractBased = isContractBasedEmployment({
        employeeType,
        roleName: linkedRole || null,
        jobRole,
        isContractRole,
      });

      const effComp = resolveEffectiveCompensation({
        isContractBased,
        monthlySalary: rawMonthlyNum,
        basicSalary: basicNum,
        hraSalary: hraNum,
        specialAllowance: specialNum,
        pfDeduction: Number(
          getField(r, ["PfDeduction"]) || existing?.pfDeduction || 1800
        ),
        ptDeduction: Number(
          getField(r, ["PtDeduction"]) || existing?.ptDeduction || 200
        ),
        tdsMode: getField(r, ["TdsMode"]) || existing?.tdsMode || "AMOUNT",
        tdsPercent: getField(r, ["TdsPercent"]) || existing?.tdsPercent || 0,
        tdsDeduction:
          getField(r, ["TdsDeduction"]) || existing?.tdsDeduction || 0,
      });

      const emailVal = getField(r, ["Email"]) || existing?.email || null;
      const activeRaw = getField(r, ["IsActive"]);

      const csvCompany = getField(r, ["Company", "Organization"]);
      const csvOrgId = getField(r, ["OrganizationId"]);
      const orgAssign = resolveOrgAssignment(
        {
          organizationId: csvOrgId || existing?.organizationId || "",
          company: csvCompany || existing?.company || "",
        },
        allPolicies,
        policy
      );

      const payload = {
        empCode,
        firstName: firstName || fullName.split(/\s+/)[0] || fullName,
        lastName:
          lastName || fullName.split(/\s+/).slice(1).join(" ") || "",
        name: fullName,
        email: emailVal,
        phone: getField(r, ["Phone"]) || existing?.phone || null,
        gender: getField(r, ["Gender"]) || existing?.gender || null,
        department:
          getField(r, ["Department"]) || existing?.department || "Operations",
        designation:
          getField(r, ["Designation"]) || existing?.designation || "Executive",
        jobRole,
        workType: getField(r, ["WorkType"]) || existing?.workType || "On-Site",
        employeeType,
        shiftName:
          getField(r, ["ShiftName"]) ||
          existing?.shiftName ||
          "General Shift (09:00 - 18:00)",
        organizationId: orgAssign.organizationId,
        company: orgAssign.company,
        workLocation:
          getField(r, ["WorkLocation"]) ||
          existing?.workLocation ||
          "Head Office",
        joinDate:
          getField(r, ["JoinDate"]) ||
          existing?.joinDate ||
          new Date().toISOString().slice(0, 10),
        contractEndDate:
          getField(r, ["ContractEndDate"]) || existing?.contractEndDate || null,
        standardHours,
        monthlySalary: effComp.monthlySalary,
        salaryPerHour:
          Math.round((effComp.monthlySalary / (26 * standardHours)) * 100) /
          100,
        basicSalary: effComp.basicSalary,
        hraSalary: effComp.hraSalary,
        specialAllowance: effComp.specialAllowance,
        pfDeduction: effComp.pfDeduction,
        ptDeduction: effComp.ptDeduction,
        tdsMode: effComp.tdsMode,
        tdsPercent: effComp.tdsPercent,
        tdsDeduction: effComp.tdsDeduction,
        freeLeaveQuota: Number(
          getField(r, ["FreeLeaveQuota"]) ||
            existing?.freeLeaveQuota ||
            policy?.defaultYearlyFreeLeave ||
            12
        ),
        casualLeaveQuota: Number(
          getField(r, ["CasualLeaveQuota"]) || existing?.casualLeaveQuota || 12
        ),
        sickLeaveQuota: Number(
          getField(r, ["SickLeaveQuota"]) || existing?.sickLeaveQuota || 10
        ),
        paidLeaveQuota: Number(
          getField(r, ["PaidLeaveQuota"]) || existing?.paidLeaveQuota || 15
        ),
        bankName: getField(r, ["BankName"]) || existing?.bankName || null,
        bankAccountNo:
          getField(r, ["BankAccountNo"]) || existing?.bankAccountNo || null,
        ifscCode: getField(r, ["IfscCode"]) || existing?.ifscCode || null,
        bankBranch:
          getField(r, ["BankBranch"]) || existing?.bankBranch || null,
        panNumber: getField(r, ["PanNumber"]) || existing?.panNumber || null,
        address: getField(r, ["Address"]) || existing?.address || null,
        city: getField(r, ["City"]) || existing?.city || null,
        state: getField(r, ["State"]) || existing?.state || null,
        country: getField(r, ["Country"]) || existing?.country || "India",
        zip: getField(r, ["Zip"]) || existing?.zip || null,
        isActive: activeRaw
          ? parseBoolFlag(activeRaw, true)
          : existing?.isActive ?? true,
      };

      const saved = existing
        ? await prisma.employee.update({
            where: { id: existing.id },
            data: payload,
          })
        : await prisma.employee.create({
            data: payload,
          });

      await syncEmployeeToContract(saved, isContractRole);

      if (linkedRole && emailVal) {
        const matchedUser = await prisma.user.findUnique({
          where: { email: emailVal },
        });
        if (matchedUser && matchedUser.id !== ctx.userId) {
          await prisma.user.update({
            where: { id: matchedUser.id },
            data: {
              employeeId: saved.id,
              role: linkedRole,
            },
          });
        }
      }

      if (existing) updated++;
      else created++;
    }

    return NextResponse.json({
      mode,
      created,
      updated,
      errors,
    });
  } catch (err) {
    console.error("Bulk employee/role import error:", err);
    return NextResponse.json(
      { error: "Failed to process bulk CSV import." },
      { status: 500 }
    );
  }
}
