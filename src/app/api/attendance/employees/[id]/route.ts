import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import {
  computeHourlyRate,
  isContractBasedEmployment,
  resolveEffectiveCompensation,
  syncEmployeeToContract,
} from "@/lib/contract-sync";
import {
  buildDeclaredHolidaySet,
  countScheduledWorkingDaysInMonth,
  currentMonthISO,
  parseWorkingDays,
} from "@/lib/utils";
import {
  doesEmployeeBelongToOrg,
  ensureOrganizationsLoaded,
  getActiveOrganizationContext,
  resolveOrgAssignment,
} from "@/lib/organization-store";
import {
  canManageAccessSettings,
  canRequestOnRoute,
  canWriteAllOnRoute,
  getSubItemAccess,
  isSystemAdminRole,
} from "@/lib/rbac";
import { applyEmployeePortalAccessUpdate } from "@/lib/employee-portal-access";

function patchOptStr(
  incoming: unknown,
  fallback: string | null
): string | null {
  if (incoming === undefined) return fallback;
  if (incoming === null) return null;
  const s = String(incoming).trim();
  return s ? s : null;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    const empAccess = getSubItemAccess(
      ctx.moduleAccess,
      "employee",
      "employees",
      ctx.role
    );
    const empReqAccess = getSubItemAccess(
      ctx.moduleAccess,
      "employee",
      "requests",
      ctx.role
    );
    if (
      !ctx.isFullAccess &&
      !canRequestOnRoute(empAccess) &&
      !canRequestOnRoute(empReqAccess)
    ) {
      return NextResponse.json(
        { error: "Read-Only roles cannot modify employee records." },
        { status: 403 }
      );
    }
    const canDirectWrite = ctx.isFullAccess || canWriteAllOnRoute(empAccess);
    if (!canDirectWrite && id !== ctx.selfEmployeeId) {
      return NextResponse.json(
        { error: "You can only request updates to your own employee record." },
        { status: 403 }
      );
    }
    const body = await req.json();

    const existing = await prisma.employee.findUnique({
      where: { id },
      include: { user: { select: { role: true } } },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Employee not found." },
        { status: 404 }
      );
    }

    const linkedRolePerm = existing.user?.role
      ? await prisma.rolePermission.findUnique({
          where: { roleName: existing.user.role },
          select: { isContractBased: true },
        })
      : null;
    const isContractRole = Boolean(linkedRolePerm?.isContractBased);

    const firstName =
      body.firstName !== undefined
        ? String(body.firstName).trim()
        : existing.firstName;
    const lastName =
      body.lastName !== undefined
        ? String(body.lastName).trim()
        : existing.lastName;

    let nextName = existing.name;
    if (body.firstName !== undefined || body.lastName !== undefined) {
      const joined = [firstName, lastName].filter(Boolean).join(" ").trim();
      if (joined) nextName = joined;
    } else if (body.name !== undefined && String(body.name).trim()) {
      nextName = String(body.name).trim();
    }

    const standardHours =
      body.standardHours !== undefined
        ? Math.max(1, Number(body.standardHours))
        : existing.standardHours;

    const nextEmployeeType =
      body.employeeType !== undefined
        ? String(body.employeeType).trim()
        : existing.employeeType;
    const nextJobRole = patchOptStr(body.jobRole, existing.jobRole);
    const onContract = isContractBasedEmployment({
      employeeType: nextEmployeeType,
      jobRole: nextJobRole,
      roleName: existing.user?.role,
      isContractRole,
    });

    const rawBasic =
      body.basicSalary !== undefined
        ? Math.max(0, Number(body.basicSalary))
        : existing.basicSalary;
    const rawHra =
      body.hraSalary !== undefined
        ? Math.max(0, Number(body.hraSalary))
        : existing.hraSalary;
    const rawSpecial =
      body.specialAllowance !== undefined
        ? Math.max(0, Number(body.specialAllowance))
        : existing.specialAllowance;
    const rawMonthly =
      body.monthlySalary !== undefined
        ? Math.max(0, Number(body.monthlySalary))
        : body.monthlyCtc !== undefined
        ? Math.max(0, Number(body.monthlyCtc))
        : existing.monthlySalary;
    const rawPf =
      body.pfDeduction !== undefined
        ? Math.max(0, Number(body.pfDeduction))
        : existing.pfDeduction;
    const rawPt =
      body.ptDeduction !== undefined
        ? Math.max(0, Number(body.ptDeduction))
        : existing.ptDeduction;

    const breakdownExplicitlyProvided =
      body.basicSalary !== undefined ||
      body.hraSalary !== undefined ||
      body.specialAllowance !== undefined;

    const comp = resolveEffectiveCompensation({
      isContractBased: onContract,
      monthlySalary: rawMonthly,
      basicSalary: rawBasic,
      hraSalary: rawHra,
      specialAllowance: rawSpecial,
      pfDeduction: rawPf,
      ptDeduction: rawPt,
      tdsMode: body.tdsMode,
      tdsPercent: body.tdsPercent,
      tdsDeduction: body.tdsDeduction,
      fallbackTdsMode: existing.tdsMode,
      fallbackTdsPercent: existing.tdsPercent,
      fallbackTdsDeduction: existing.tdsDeduction,
      breakdownExplicitlyProvided,
    });

    const monthlySalary = comp.monthlySalary;

    const curMonth = currentMonthISO();
    const [cy, cm] = curMonth.split("-").map(Number);
    const requestedOrgId =
      body.organizationId !== undefined
        ? String(body.organizationId || "").trim()
        : null;
    const [orgCtx, allPolicies, curMonthHolidays] = await Promise.all([
      getActiveOrganizationContext({
        explicitOrgId:
          requestedOrgId !== null ? requestedOrgId : existing.organizationId,
        userId: ctx.userId,
      }),
      ensureOrganizationsLoaded(),
      prisma.holiday.findMany({ where: { date: { startsWith: `${curMonth}-` } } }),
    ]);
    if (canDirectWrite && !isSystemAdminRole(ctx.role)) {
      const empInManagerOrgs = orgCtx.organizations.some((org) =>
        doesEmployeeBelongToOrg(existing, org)
      );
      if (!empInManagerOrgs) {
        return NextResponse.json(
          { error: "You can only manage employees in organizations assigned to you." },
          { status: 403 }
        );
      }
      if (
        requestedOrgId &&
        !orgCtx.organizations.some((o) => o.id === requestedOrgId)
      ) {
        return NextResponse.json(
          { error: "You can only move employees to organizations assigned to you." },
          { status: 403 }
        );
      }
    }
    const policyRow = orgCtx.activePolicy;
    const resolvedOrg =
      body.organizationId !== undefined || body.company !== undefined
        ? resolveOrgAssignment(
            {
              organizationId:
                body.organizationId !== undefined
                  ? body.organizationId
                  : undefined,
              company:
                body.company !== undefined ? body.company : existing.company,
            },
            isSystemAdminRole(ctx.role) ? allPolicies : orgCtx.accessiblePolicies,
            policyRow
          )
        : {
            organizationId: existing.organizationId,
            company: existing.company,
          };
    const workDaysInMonth = Math.max(
      1,
      countScheduledWorkingDaysInMonth(
        cy,
        cm,
        parseWorkingDays(policyRow?.workingDays),
        buildDeclaredHolidaySet(curMonthHolidays)
      )
    );

    const salaryPerHour =
      body.salaryPerHour !== undefined && Number(body.salaryPerHour) > 0
        ? Math.max(0, Number(body.salaryPerHour))
        : computeHourlyRate(monthlySalary, standardHours, workDaysInMonth);

    const nextData = {
      photoUrl: patchOptStr(body.photoUrl, existing.photoUrl),
      empCode:
        body.empCode !== undefined
          ? String(body.empCode).trim().toUpperCase()
          : existing.empCode,
      firstName,
      lastName,
      name: nextName,
      email: patchOptStr(body.email, existing.email),
      phone: patchOptStr(body.phone, existing.phone),
      gender: patchOptStr(body.gender, existing.gender),

      // Contact & Address
      address: patchOptStr(body.address, existing.address),
      country: patchOptStr(body.country, existing.country),
      state: patchOptStr(body.state, existing.state),
      city: patchOptStr(body.city, existing.city),
      zip: patchOptStr(body.zip, existing.zip),

      // Personal Details
      dob: patchOptStr(body.dob, existing.dob),
      qualification: patchOptStr(body.qualification, existing.qualification),
      experience: patchOptStr(body.experience, existing.experience),
      maritalStatus: patchOptStr(body.maritalStatus, existing.maritalStatus),
      children:
        body.children !== undefined
          ? Math.max(0, Math.round(Number(body.children)))
          : existing.children,

      // Emergency Contact
      emergencyContactName: patchOptStr(
        body.emergencyContactName,
        existing.emergencyContactName
      ),
      emergencyContactPhone: patchOptStr(
        body.emergencyContactPhone,
        existing.emergencyContactPhone
      ),
      emergencyContactRelation: patchOptStr(
        body.emergencyContactRelation,
        existing.emergencyContactRelation
      ),

      // Position
      department:
        body.department !== undefined
          ? String(body.department).trim()
          : existing.department,
      designation:
        body.designation !== undefined
          ? String(body.designation).trim()
          : body.jobPosition !== undefined
          ? String(body.jobPosition).trim()
          : existing.designation,
      jobRole: patchOptStr(body.jobRole, existing.jobRole),

      // Employment Details
      workType:
        body.workType !== undefined
          ? String(body.workType).trim()
          : existing.workType,
      employeeType:
        body.employeeType !== undefined
          ? String(body.employeeType).trim()
          : existing.employeeType,
      shiftName:
        body.shiftName !== undefined
          ? String(body.shiftName).trim()
          : existing.shiftName,
      organizationId: resolvedOrg.organizationId,
      company: resolvedOrg.company,

      // Reporting & Location
      managerId:
        body.managerId !== undefined
          ? body.managerId || null
          : existing.managerId,
      workLocation: patchOptStr(body.workLocation, existing.workLocation),
      tags: patchOptStr(body.tags, existing.tags),

      // Contact & Compensation
      workEmail: patchOptStr(body.workEmail, existing.workEmail),
      workPhone: patchOptStr(body.workPhone, existing.workPhone),
      joinDate:
        body.joinDate !== undefined
          ? String(body.joinDate)
          : existing.joinDate,
      contractEndDate: patchOptStr(
        body.contractEndDate,
        existing.contractEndDate
      ),

      // Salary & Deductions
      standardHours,
      monthlySalary,
      salaryPerHour,
      basicSalary: comp.basicSalary,
      hraSalary: comp.hraSalary,
      specialAllowance: comp.specialAllowance,
      pfDeduction: comp.pfDeduction,
      ptDeduction: comp.ptDeduction,
      tdsDeduction: comp.tdsDeduction,
      tdsMode: comp.tdsMode,
      tdsPercent: comp.tdsPercent,

      // Leave Policy
      freeLeaveQuota:
        body.freeLeaveQuota !== undefined
          ? Math.max(0, Number(body.freeLeaveQuota))
          : existing.freeLeaveQuota,
      freeLeavePerMonthCap:
        body.freeLeavePerMonthCap !== undefined
          ? body.freeLeavePerMonthCap === null ||
            body.freeLeavePerMonthCap === ""
            ? null
            : Math.max(0, Number(body.freeLeavePerMonthCap))
          : existing.freeLeavePerMonthCap,
      freeLeaveCustomJson:
        body.freeLeaveCustomJson !== undefined
          ? body.freeLeaveCustomJson === null || body.freeLeaveCustomJson === ""
            ? null
            : typeof body.freeLeaveCustomJson === "string"
            ? body.freeLeaveCustomJson
            : JSON.stringify(body.freeLeaveCustomJson)
          : existing.freeLeaveCustomJson,
      casualLeaveQuota:
        body.casualLeaveQuota !== undefined
          ? Math.max(0, Number(body.casualLeaveQuota))
          : existing.casualLeaveQuota,
      sickLeaveQuota:
        body.sickLeaveQuota !== undefined
          ? Math.max(0, Number(body.sickLeaveQuota))
          : existing.sickLeaveQuota,
      paidLeaveQuota:
        body.paidLeaveQuota !== undefined
          ? Math.max(0, Number(body.paidLeaveQuota))
          : existing.paidLeaveQuota,

      // Account Information
      bankName: patchOptStr(body.bankName, existing.bankName),
      bankAccountNo: patchOptStr(body.bankAccountNo, existing.bankAccountNo),
      ifscCode: patchOptStr(body.ifscCode, existing.ifscCode),
      bankBranch: patchOptStr(body.bankBranch, existing.bankBranch),
      panNumber: patchOptStr(body.panNumber, existing.panNumber),

      // Bank Address
      bankAddress: patchOptStr(body.bankAddress, existing.bankAddress),
      bankCountry: patchOptStr(body.bankCountry, existing.bankCountry),
      bankState: patchOptStr(body.bankState, existing.bankState),
      bankCity: patchOptStr(body.bankCity, existing.bankCity),

      isActive:
        body.isActive !== undefined
          ? Boolean(body.isActive)
          : existing.isActive,
    };

    if (!canDirectWrite) {
      const existingRec = existing as unknown as Record<string, unknown>;
      const beforeDiff: Record<string, unknown> = {};
      const proposedDiff: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(nextData)) {
        if (String(existingRec[k] ?? "") !== String(v ?? "")) {
          beforeDiff[k] = existingRec[k];
          proposedDiff[k] = v;
        }
      }
      const changedKeys = Object.keys(proposedDiff)
        .filter((k) => k !== "photoUrl")
        .join(", ");
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "EMPLOYEE",
        actionType: "UPDATE_EMPLOYEE",
        targetId: id,
        title: `Employee Update (${changedKeys || existing.name})`,
        beforeData: beforeDiff,
        proposedData: Object.keys(proposedDiff).length > 0 ? proposedDiff : nextData,
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Update request submitted for Admin/Manager approval. Showing last approved details until approved.",
        },
        { status: 202 }
      );
    }

    const updated = await prisma.employee.update({
      where: { id },
      data: nextData,
    });

    if (resolvedOrg.organizationId && resolvedOrg.organizationId !== existing.organizationId) {
      await prisma.user.updateMany({
        where: {
          employeeId: id,
          OR: [
            { organizationId: existing.organizationId },
            { organizationId: null },
          ],
        },
        data: { organizationId: resolvedOrg.organizationId },
      });
    }

    await syncEmployeeToContract(updated, isContractRole);

    let inviteUrl: string | null = null;
    let finalContract = onContract;
    if (
      canManageAccessSettings(ctx.role) &&
      body.portalAccess &&
      typeof body.portalAccess === "object"
    ) {
      const portalRes = await applyEmployeePortalAccessUpdate({
        employeeId: id,
        actingUserId: ctx.userId,
        actingUserName: ctx.userName,
        actingUserEmail: ctx.userEmail,
        origin: resolvePublicOrigin(req),
        input: body.portalAccess,
      });
      if (portalRes.error) {
        return NextResponse.json(
          { error: portalRes.error },
          { status: portalRes.status || 400 }
        );
      }
      inviteUrl = portalRes.inviteUrl || null;
      if (portalRes.isContractRole !== undefined) {
        await syncEmployeeToContract(updated, portalRes.isContractRole);
        finalContract = isContractBasedEmployment({
          employeeType: updated.employeeType,
          jobRole: updated.jobRole,
          roleName: portalRes.linkedRole,
          isContractRole: portalRes.isContractRole,
        });
      }
    }

    return NextResponse.json({
      employee: { ...updated, isContractBased: finalContract },
      inviteUrl,
    });
  } catch (err) {
    console.error("Update employee error:", err);
    return NextResponse.json(
      { error: "Failed to update employee." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    const empAccess = getSubItemAccess(
      ctx.moduleAccess,
      "employee",
      "employees",
      ctx.role
    );
    if (
      !ctx.isFullAccess &&
      empAccess !== "WRITE" &&
      empAccess !== "WRITE_ALL"
    ) {
      return NextResponse.json(
        { error: "Read-Only and Read & Request roles cannot delete employee records." },
        { status: 403 }
      );
    }
    const canDirectWrite = ctx.isFullAccess || canWriteAllOnRoute(empAccess);
    if (!canDirectWrite && id !== ctx.selfEmployeeId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!canDirectWrite) {
      const emp = await prisma.employee.findUnique({ where: { id } });
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "EMPLOYEE",
        actionType: "DELETE_EMPLOYEE",
        targetId: id,
        title: `Delete Employee Record: ${emp?.name || id}`,
        proposedData: { id, name: emp?.name || id },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Delete request submitted for Admin/Manager approval. Record remains unchanged until approved.",
        },
        { status: 202 }
      );
    }
    if (canDirectWrite && !isSystemAdminRole(ctx.role)) {
      const [empToDelete, orgCtx] = await Promise.all([
        prisma.employee.findUnique({ where: { id } }),
        getActiveOrganizationContext({ userId: ctx.userId }),
      ]);
      if (!empToDelete) {
        return NextResponse.json(
          { error: "Employee not found." },
          { status: 404 }
        );
      }
      if (
        !orgCtx.organizations.some((org) =>
          doesEmployeeBelongToOrg(empToDelete, org)
        )
      ) {
        return NextResponse.json(
          { error: "You can only delete employees in organizations assigned to you." },
          { status: 403 }
        );
      }
    }
    await prisma.employee.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete employee error:", err);
    return NextResponse.json(
      { error: "Failed to delete employee." },
      { status: 500 }
    );
  }
}
