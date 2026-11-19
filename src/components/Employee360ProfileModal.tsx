"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { type OrganizationInfo } from "@/components/AppShell";
import {
  EMPLOYEE_PROFILE_SECTIONS,
  getDefaultRolePermissions,
  getProfileFieldAccess,
  isProfileSectionEffectivelyVisible,
  PROFILE_SECTION_GROUPS,
  type DocumentAccessConfig,
  type EmployeeProfileSectionKey,
  type ModuleAccessMap,
  type PolicyAccessLevel,
  type ProfileAccessMap,
  type ProfileSectionGroup,
} from "@/lib/rbac";
import { isContractBasedEmployment } from "@/lib/contract-rules";
import { parseEmployeeFreeLeaveOverride } from "@/lib/free-leave-policy";
import { EmployeeRoleAccessOverview } from "@/components/EmployeeRoleAccessOverview";
import InfoTooltip from "@/components/InfoTooltip";
import { Edit3, Eye, X } from "lucide-react";

export interface RoleSummaryItem {
  roleName: string;
  label: string;
  isContractBased: boolean;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess: DocumentAccessConfig;
  policyAccess: PolicyAccessLevel;
}

export interface ProfileModalEmployee {
  id: string;
  photoUrl?: string | null;
  empCode: string;
  firstName?: string;
  lastName?: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  gender?: string | null;

  address?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  zip?: string | null;

  dob?: string | null;
  qualification?: string | null;
  experience?: string | null;
  maritalStatus?: string | null;
  children?: number;

  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;

  department?: string;
  designation?: string;
  jobRole?: string | null;
  linkedRole?: string | null;
  linkedUserEmail?: string | null;
  linkedUserStatus?: string | null;
  allowedOrgIds?: string[];
  isContractBased?: boolean;

  workType?: string;
  employeeType?: string;
  shiftName?: string;
  organizationId?: string | null;
  company?: string | null;

  managerId?: string | null;
  workLocation?: string | null;
  tags?: string | null;

  workEmail?: string | null;
  workPhone?: string | null;
  joinDate?: string;
  contractEndDate?: string | null;

  standardHours?: number;
  monthlySalary?: number;
  salaryPerHour?: number;
  basicSalary?: number;
  hraSalary?: number;
  specialAllowance?: number;
  pfDeduction?: number;
  ptDeduction?: number;
  tdsDeduction?: number;
  tdsMode?: string;
  tdsPercent?: number;

  freeLeaveQuota?: number;
  freeLeavePerMonthCap?: number | null;
  freeLeaveCustomJson?: string | null;
  casualLeaveQuota?: number;
  sickLeaveQuota?: number;
  paidLeaveQuota?: number;

  bankName?: string | null;
  bankAccountNo?: string | null;
  ifscCode?: string | null;
  bankBranch?: string | null;
  panNumber?: string | null;

  bankAddress?: string | null;
  bankCountry?: string | null;
  bankState?: string | null;
  bankCity?: string | null;

  isActive: boolean;
  leaveUsage?: {
    freeUsed: number;
    freeRemaining: number;
    freeCarriedForward?: number;
    freeEarnedThisMonth?: number;
    freeModeSummary?: string;
    unpaidUsed: number;
    totalSalaryDeducted: number;
  };
}

function DetailTile({
  label,
  value,
  mono = false,
  spanFull = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  spanFull?: boolean;
}) {
  return (
    <div
      className={`p-3 rounded-xl bg-slate-50 border border-slate-200/70 ${
        spanFull ? "sm:col-span-2 md:col-span-3" : ""
      }`}
    >
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </div>
      <div
        className={`text-xs font-bold text-slate-900 mt-0.5 break-words ${
          mono ? "font-mono" : ""
        }`}
      >
        {value === null || value === undefined || value === "" ? "—" : value}
      </div>
    </div>
  );
}

export function Employee360ProfileModal({
  emp,
  allEmployees,
  organizations,
  sessionOrg,
  viewerRole,
  viewerProfileAccess,
  viewerEmployeeId,
  roleDefs,
  isReadOnly,
  onClose,
  onEdit,
}: {
  emp: ProfileModalEmployee;
  allEmployees: Array<{ id: string; name: string; empCode: string }>;
  organizations: OrganizationInfo[];
  sessionOrg: OrganizationInfo;
  viewerRole?: string | null;
  viewerProfileAccess: ProfileAccessMap;
  viewerEmployeeId?: string | null;
  roleDefs: RoleSummaryItem[];
  isReadOnly: boolean;
  onClose: () => void;
  onEdit?: (emp: ProfileModalEmployee) => void;
}) {
  const [activeGroup, setActiveGroup] = useState<"ALL" | ProfileSectionGroup>(
    "ALL"
  );

  const profIsContract = isContractBasedEmployment({
    employeeType: emp.employeeType,
    roleName: emp.linkedRole,
    jobRole: emp.jobRole,
    isContractRole: emp.isContractBased,
  });

  const isFieldVisible = (secKey: EmployeeProfileSectionKey, field: string) =>
    getProfileFieldAccess(viewerProfileAccess, secKey, field, viewerRole) !==
    "HIDDEN";

  const visibleSections = useMemo(() => {
    return EMPLOYEE_PROFILE_SECTIONS.filter((sec) => {
      if (sec.key === "salaryContract" && !profIsContract) return false;
      if (sec.key === "salaryTaxDeduction" && profIsContract) return false;
      return isProfileSectionEffectivelyVisible(
        viewerProfileAccess,
        sec,
        viewerRole
      );
    });
  }, [viewerProfileAccess, viewerRole, profIsContract]);

  const availableGroups = useMemo(() => {
    const set = new Set(visibleSections.map((s) => s.group));
    return PROFILE_SECTION_GROUPS.filter(
      (g) => g.id === "ALL" || set.has(g.id)
    );
  }, [visibleSections]);

  const displayedSections = useMemo(() => {
    if (activeGroup === "ALL") return visibleSections;
    return visibleSections.filter((s) => s.group === activeGroup);
  }, [visibleSections, activeGroup]);

  const salarySecKey: EmployeeProfileSectionKey = profIsContract
    ? "salaryContract"
    : "salaryTaxDeduction";
  const showCompCard =
    visibleSections.some((s) => s.key === salarySecKey) &&
    (isFieldVisible(salarySecKey, "monthlySalary") ||
      isFieldVisible(salarySecKey, "basicSalary"));
  const showLeaveCard = visibleSections.some((s) => s.key === "leavePolicy");
  const showScheduleCard =
    isFieldVisible("employmentDetails", "shiftName") ||
    isFieldVisible("contactCompensation", "joinDate");

  const breakdownGross =
    (emp.basicSalary || 0) + (emp.hraSalary || 0) + (emp.specialAllowance || 0);
  const displayGross = profIsContract
    ? emp.monthlySalary || 0
    : breakdownGross > 0
    ? breakdownGross
    : emp.monthlySalary || 0;

  const managerObj = emp.managerId
    ? allEmployees.find((m) => m.id === emp.managerId)
    : null;
  const orgObj =
    organizations.find((o) => o.id === emp.organizationId) ||
    organizations.find(
      (o) =>
        emp.company &&
        o.companyName.trim().toLowerCase() === emp.company.trim().toLowerCase()
    ) ||
    sessionOrg;

  const freeOv = parseEmployeeFreeLeaveOverride(emp.freeLeaveCustomJson);
  const targetRoleName = (emp.linkedRole || "EMPLOYEE").toUpperCase();
  const targetRoleSummary = roleDefs.find((r) => r.roleName === targetRoleName);
  const targetDefaults = getDefaultRolePermissions(targetRoleName);

  const initials = emp.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3.5">
            {isFieldVisible("basicIdentity", "photoUrl") && emp.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={emp.photoUrl}
                alt={emp.name}
                className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-sm shrink-0">
                {initials || "EM"}
              </div>
            )}
            <div>
              <h3 className="font-bold text-slate-900 text-lg flex flex-wrap items-center gap-2">
                <span>{emp.name}</span>
                {isFieldVisible("basicIdentity", "empCode") && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {emp.empCode}
                  </span>
                )}
                {isFieldVisible("basicIdentity", "isActive") && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      emp.isActive
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {emp.isActive ? "Active" : "Archived"}
                  </span>
                )}
                {isFieldVisible("rolePortalAccess", "linkedRole") &&
                  emp.linkedRole && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 uppercase">
                      {emp.linkedRole}
                    </span>
                  )}
              </h3>
              <p className="text-xs text-slate-500">
                {[
                  isFieldVisible("position", "designation") ? emp.designation : null,
                  isFieldVisible("position", "department") ? emp.department : null,
                  isFieldVisible("employmentDetails", "workType")
                    ? emp.workType || "On-Site"
                    : null,
                ]
                  .filter(Boolean)
                  .join(" • ") || "Employee Profile"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(viewerEmployeeId === emp.id || !isReadOnly) && (
              <Link
                href={
                  viewerEmployeeId === emp.id
                    ? "/my-profile"
                    : `/my-profile?employeeId=${emp.id}`
                }
                className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold"
              >
                Self-Service View →
              </Link>
            )}
            {!isReadOnly && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(emp)}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Full Profile</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Group Filter Strip */}
        {availableGroups.length > 1 && (
          <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap gap-1.5 shrink-0">
            {availableGroups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGroup(g.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  activeGroup === g.id
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* Role-filtered KPI Cards */}
          {(showCompCard || showLeaveCard || showScheduleCard) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {showCompCard && (
                <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200">
                  <div className="text-[10px] uppercase font-bold text-indigo-700 flex items-center gap-1">
                    <span>
                      {profIsContract
                        ? "Contract Monthly CTC"
                        : "Monthly Gross (Salary Breakdown)"}
                    </span>
                    <InfoTooltip
                      content={
                        profIsContract
                          ? "Contract-based salary and TDS are governed by the active contract agreement."
                          : "Regular employee salary and TDS are calculated strictly from Basic + HRA + Special Allowance."
                      }
                    />
                  </div>
                  <div className="text-lg font-bold text-slate-900 mt-0.5">
                    ₹{displayGross.toLocaleString("en-IN")}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {profIsContract
                      ? `Fee: ₹${emp.basicSalary ?? 0} • ₹${
                          emp.salaryPerHour || 0
                        }/hr`
                      : `Basic ₹${emp.basicSalary ?? 0} + HRA ₹${
                          emp.hraSalary ?? 0
                        } + Spcl ₹${emp.specialAllowance ?? 0}`}
                    {isFieldVisible(salarySecKey, "tdsDeduction")
                      ? ` • TDS: ₹${emp.tdsDeduction || 0}${
                          emp.tdsMode === "PERCENT" && (emp.tdsPercent ?? 0) > 0
                            ? ` (${emp.tdsPercent}%)`
                            : ""
                        }`
                      : ""}
                  </div>
                </div>
              )}

              {showLeaveCard && (
                <div className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200">
                  <div className="text-[10px] uppercase font-bold text-teal-700">
                    Free Leave Balance
                  </div>
                  <div className="text-lg font-bold text-teal-800 mt-0.5">
                    {emp.leaveUsage?.freeRemaining ?? emp.freeLeaveQuota ?? 0} avail /{" "}
                    {emp.freeLeaveQuota ?? 0} yr
                  </div>
                  {emp.leaveUsage?.freeModeSummary && (
                    <div className="text-[10px] font-semibold text-teal-700 mt-0.5">
                      {emp.leaveUsage.freeModeSummary}
                      {(emp.leaveUsage.freeCarriedForward || 0) > 0
                        ? ` (${emp.leaveUsage.freeCarriedForward}d carried)`
                        : ""}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {isFieldVisible("leavePolicy", "casualLeaveQuota")
                      ? `CL: ${emp.casualLeaveQuota ?? 0}`
                      : ""}
                    {isFieldVisible("leavePolicy", "sickLeaveQuota")
                      ? ` • SL: ${emp.sickLeaveQuota ?? 0}`
                      : ""}
                    {isFieldVisible("leavePolicy", "paidLeaveQuota")
                      ? ` • PL: ${emp.paidLeaveQuota ?? 0}`
                      : ""}
                  </div>
                </div>
              )}

              {showScheduleCard && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] uppercase font-bold text-slate-500">
                    Shift &amp; Schedule
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">
                    {isFieldVisible("employmentDetails", "shiftName")
                      ? emp.shiftName || "General Shift"
                      : "Joined"}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isFieldVisible("contactCompensation", "joinDate")
                      ? `Joined: ${emp.joinDate || "—"}`
                      : ""}
                  </div>
                  <div className="pt-2 flex flex-wrap gap-1.5">
                    <Link
                      href={`/salary-slips?empId=${emp.id}`}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200 text-[11px]"
                    >
                      Salary Slip →
                    </Link>
                    <Link
                      href="/payroll?tab=contracts"
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200 text-[11px]"
                    >
                      Contract →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {visibleSections.length === 0 ? (
            <div className="p-8 rounded-2xl border border-slate-200 text-center text-slate-500">
              All Employee Profile sections are set to <b>Hidden</b> for your
              role (<b>{viewerRole}</b>).
            </div>
          ) : (
            <div className="space-y-4">
              {displayedSections.map((sec) => {
                const secPerm = viewerProfileAccess?.[sec.key] || "READ";
                const anyWrite = sec.fieldDefs.some(
                  (fd) =>
                    getProfileFieldAccess(
                      viewerProfileAccess,
                      sec.key,
                      fd.key,
                      viewerRole
                    ) === "WRITE"
                );
                return (
                  <div
                    key={sec.key}
                    className="rounded-2xl border border-slate-200/90 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-xs">
                          {sec.title}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {sec.subtitle}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                          anyWrite || secPerm === "WRITE"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        <Eye className="w-2.5 h-2.5" />
                        <span>
                          {anyWrite || secPerm === "WRITE"
                            ? "Read & Write"
                            : "Read Only"}
                        </span>
                      </span>
                    </div>

                    <div className="p-4">
                      {sec.key === "basicIdentity" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {isFieldVisible("basicIdentity", "empCode") && (
                            <DetailTile label="Emp Code" value={emp.empCode} mono />
                          )}
                          {isFieldVisible("basicIdentity", "firstName") && (
                            <DetailTile
                              label="First Name"
                              value={
                                emp.firstName || emp.name.split(" ")[0] || ""
                              }
                            />
                          )}
                          {isFieldVisible("basicIdentity", "lastName") && (
                            <DetailTile
                              label="Last Name"
                              value={
                                emp.lastName ||
                                emp.name.split(" ").slice(1).join(" ")
                              }
                            />
                          )}
                          {isFieldVisible("basicIdentity", "email") && (
                            <DetailTile label="Personal Email" value={emp.email} />
                          )}
                          {isFieldVisible("basicIdentity", "phone") && (
                            <DetailTile label="Phone" value={emp.phone} />
                          )}
                          {isFieldVisible("basicIdentity", "gender") && (
                            <DetailTile label="Gender" value={emp.gender} />
                          )}
                          {isFieldVisible("basicIdentity", "isActive") && (
                            <DetailTile
                              label="Status"
                              value={emp.isActive ? "Active" : "Archived"}
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "contactAddress" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                          {isFieldVisible("contactAddress", "address") && (
                            <DetailTile
                              label="Residential Address"
                              value={emp.address}
                              spanFull
                            />
                          )}
                          {isFieldVisible("contactAddress", "country") && (
                            <DetailTile label="Country" value={emp.country} />
                          )}
                          {isFieldVisible("contactAddress", "state") && (
                            <DetailTile label="State" value={emp.state} />
                          )}
                          {isFieldVisible("contactAddress", "city") && (
                            <DetailTile label="City" value={emp.city} />
                          )}
                          {isFieldVisible("contactAddress", "zip") && (
                            <DetailTile label="Zip / PIN" value={emp.zip} mono />
                          )}
                        </div>
                      )}

                      {sec.key === "personalDetails" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                          {isFieldVisible("personalDetails", "dob") && (
                            <DetailTile label="Date of Birth" value={emp.dob} />
                          )}
                          {isFieldVisible("personalDetails", "qualification") && (
                            <DetailTile
                              label="Qualification"
                              value={emp.qualification}
                            />
                          )}
                          {isFieldVisible("personalDetails", "experience") && (
                            <DetailTile label="Experience" value={emp.experience} />
                          )}
                          {isFieldVisible("personalDetails", "maritalStatus") && (
                            <DetailTile
                              label="Marital Status"
                              value={emp.maritalStatus}
                            />
                          )}
                          {isFieldVisible("personalDetails", "children") && (
                            <DetailTile
                              label="Children"
                              value={String(emp.children ?? 0)}
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "emergencyContact" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {isFieldVisible(
                            "emergencyContact",
                            "emergencyContactName"
                          ) && (
                            <DetailTile
                              label="Contact Name"
                              value={emp.emergencyContactName}
                            />
                          )}
                          {isFieldVisible(
                            "emergencyContact",
                            "emergencyContactPhone"
                          ) && (
                            <DetailTile
                              label="Contact Phone"
                              value={emp.emergencyContactPhone}
                            />
                          )}
                          {isFieldVisible(
                            "emergencyContact",
                            "emergencyContactRelation"
                          ) && (
                            <DetailTile
                              label="Relationship"
                              value={emp.emergencyContactRelation}
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "position" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {isFieldVisible("position", "department") && (
                            <DetailTile label="Department" value={emp.department} />
                          )}
                          {isFieldVisible("position", "designation") && (
                            <DetailTile
                              label="Job Position"
                              value={emp.designation}
                            />
                          )}
                          {isFieldVisible("position", "jobRole") && (
                            <DetailTile label="Job Role" value={emp.jobRole} />
                          )}
                        </div>
                      )}

                      {sec.key === "employmentDetails" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                          {isFieldVisible("employmentDetails", "workType") && (
                            <DetailTile label="Work Type" value={emp.workType} />
                          )}
                          {isFieldVisible(
                            "employmentDetails",
                            "employeeType"
                          ) && (
                            <DetailTile
                              label="Employee Type"
                              value={emp.employeeType}
                            />
                          )}
                          {isFieldVisible("employmentDetails", "shiftName") && (
                            <DetailTile label="Shift" value={emp.shiftName} />
                          )}
                          {isFieldVisible(
                            "employmentDetails",
                            "organizationId"
                          ) && (
                            <DetailTile
                              label="Organization"
                              value={
                                orgObj
                                  ? `${orgObj.brandName} — ${orgObj.companyName}`
                                  : emp.company
                              }
                            />
                          )}
                          {isFieldVisible(
                            "employmentDetails",
                            "standardHours"
                          ) && (
                            <DetailTile
                              label="Shift Hours / Day"
                              value={`${emp.standardHours ?? 8.5} hrs`}
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "reportingLocation" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {isFieldVisible("reportingLocation", "managerId") && (
                            <DetailTile
                              label="Reporting Manager"
                              value={
                                managerObj
                                  ? `${managerObj.name} (${managerObj.empCode})`
                                  : emp.managerId || "Top-Level / No Manager"
                              }
                            />
                          )}
                          {isFieldVisible(
                            "reportingLocation",
                            "workLocation"
                          ) && (
                            <DetailTile
                              label="Work Location"
                              value={emp.workLocation}
                            />
                          )}
                          {isFieldVisible("reportingLocation", "tags") && (
                            <DetailTile label="Tags" value={emp.tags} />
                          )}
                        </div>
                      )}

                      {sec.key === "contactCompensation" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                          {isFieldVisible(
                            "contactCompensation",
                            "workEmail"
                          ) && (
                            <DetailTile label="Work Email" value={emp.workEmail} />
                          )}
                          {isFieldVisible(
                            "contactCompensation",
                            "workPhone"
                          ) && (
                            <DetailTile label="Work Phone" value={emp.workPhone} />
                          )}
                          {isFieldVisible("contactCompensation", "joinDate") && (
                            <DetailTile
                              label="Joining Date"
                              value={emp.joinDate}
                            />
                          )}
                          {isFieldVisible(
                            "contactCompensation",
                            "contractEndDate"
                          ) && (
                            <DetailTile
                              label="Contract End Date"
                              value={emp.contractEndDate}
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "salaryContract" && profIsContract && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                          {isFieldVisible("salaryContract", "basicSalary") && (
                            <DetailTile
                              label="Contract Basic / Fee"
                              value={`₹${Number(emp.basicSalary || 0).toLocaleString(
                                "en-IN"
                              )}`}
                            />
                          )}
                          {isFieldVisible("salaryContract", "monthlySalary") && (
                            <DetailTile
                              label="Monthly CTC"
                              value={`₹${Number(
                                emp.monthlySalary || 0
                              ).toLocaleString("en-IN")}`}
                            />
                          )}
                          {isFieldVisible("salaryContract", "salaryPerHour") && (
                            <DetailTile
                              label="Hourly Rate"
                              value={`₹${emp.salaryPerHour || 0}/hr`}
                            />
                          )}
                          {isFieldVisible("salaryContract", "standardHours") && (
                            <DetailTile
                              label="Standard Hours"
                              value={`${emp.standardHours || 8.5} hrs/day`}
                            />
                          )}
                          {isFieldVisible("salaryContract", "tdsDeduction") && (
                            <DetailTile
                              label="TDS Deduction"
                              value={`₹${emp.tdsDeduction || 0}${
                                emp.tdsMode === "PERCENT"
                                  ? ` (${emp.tdsPercent || 0}%)`
                                  : ""
                              }`}
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "salaryTaxDeduction" && !profIsContract && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                          {isFieldVisible(
                            "salaryTaxDeduction",
                            "basicSalary"
                          ) && (
                            <DetailTile
                              label="Basic Salary"
                              value={`₹${Number(emp.basicSalary || 0).toLocaleString(
                                "en-IN"
                              )}`}
                            />
                          )}
                          {isFieldVisible("salaryTaxDeduction", "hraSalary") && (
                            <DetailTile
                              label="HRA"
                              value={`₹${Number(emp.hraSalary || 0).toLocaleString(
                                "en-IN"
                              )}`}
                            />
                          )}
                          {isFieldVisible(
                            "salaryTaxDeduction",
                            "specialAllowance"
                          ) && (
                            <DetailTile
                              label="Special Allowance"
                              value={`₹${Number(
                                emp.specialAllowance || 0
                              ).toLocaleString("en-IN")}`}
                            />
                          )}
                          {isFieldVisible(
                            "salaryTaxDeduction",
                            "pfDeduction"
                          ) && (
                            <DetailTile
                              label="PF Deduction"
                              value={`₹${Number(emp.pfDeduction || 0).toLocaleString(
                                "en-IN"
                              )}`}
                            />
                          )}
                          {isFieldVisible(
                            "salaryTaxDeduction",
                            "ptDeduction"
                          ) && (
                            <DetailTile
                              label="PT Deduction"
                              value={`₹${Number(emp.ptDeduction || 0).toLocaleString(
                                "en-IN"
                              )}`}
                            />
                          )}
                          {isFieldVisible(
                            "salaryTaxDeduction",
                            "tdsDeduction"
                          ) && (
                            <DetailTile
                              label="TDS Deduction"
                              value={`₹${emp.tdsDeduction || 0}${
                                emp.tdsMode === "PERCENT"
                                  ? ` (${emp.tdsPercent || 0}%)`
                                  : ""
                              }`}
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "leavePolicy" && (
                        <div className="space-y-2.5">
                          {isFieldVisible("leavePolicy", "freeLeaveCustomJson") && (
                            <DetailTile
                              label="Custom Free Leave Condition"
                              value={
                                freeOv.useCustomRule
                                  ? `${freeOv.accrualMode} (${
                                      freeOv.earnedPerMonth ?? 1
                                    }d/mo${
                                      (freeOv.maxAccumulatedBalance || 0) > 0
                                        ? `, cap ${freeOv.maxAccumulatedBalance}d`
                                        : ""
                                    })`
                                  : "Follows Organization Default Rule"
                              }
                            />
                          )}
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                            {isFieldVisible("leavePolicy", "freeLeaveQuota") && (
                              <DetailTile
                                label="Yearly Free Leave"
                                value={`${emp.freeLeaveQuota ?? 0} days`}
                              />
                            )}
                            {isFieldVisible(
                              "leavePolicy",
                              "freeLeavePerMonthCap"
                            ) && (
                              <DetailTile
                                label="Monthly Cap"
                                value={
                                  emp.freeLeavePerMonthCap !== null &&
                                  emp.freeLeavePerMonthCap !== undefined
                                    ? `${emp.freeLeavePerMonthCap} days`
                                    : "Org Default"
                                }
                              />
                            )}
                            {isFieldVisible("leavePolicy", "casualLeaveQuota") && (
                              <DetailTile
                                label="Casual Leave"
                                value={`${emp.casualLeaveQuota ?? 0} days`}
                              />
                            )}
                            {isFieldVisible("leavePolicy", "sickLeaveQuota") && (
                              <DetailTile
                                label="Sick Leave"
                                value={`${emp.sickLeaveQuota ?? 0} days`}
                              />
                            )}
                            {isFieldVisible("leavePolicy", "paidLeaveQuota") && (
                              <DetailTile
                                label="Paid Leave"
                                value={`${emp.paidLeaveQuota ?? 0} days`}
                              />
                            )}
                          </div>
                        </div>
                      )}

                      {sec.key === "accountInformation" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                          {isFieldVisible("accountInformation", "bankName") && (
                            <DetailTile label="Bank Name" value={emp.bankName} />
                          )}
                          {isFieldVisible(
                            "accountInformation",
                            "bankAccountNo"
                          ) && (
                            <DetailTile
                              label="Account No"
                              value={emp.bankAccountNo}
                              mono
                            />
                          )}
                          {isFieldVisible("accountInformation", "ifscCode") && (
                            <DetailTile
                              label="IFSC Code"
                              value={emp.ifscCode}
                              mono
                            />
                          )}
                          {isFieldVisible("accountInformation", "bankBranch") && (
                            <DetailTile label="Branch" value={emp.bankBranch} />
                          )}
                          {isFieldVisible("accountInformation", "panNumber") && (
                            <DetailTile
                              label="PAN Number"
                              value={emp.panNumber}
                              mono
                            />
                          )}
                        </div>
                      )}

                      {sec.key === "bankAddress" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                          {isFieldVisible("bankAddress", "bankAddress") && (
                            <DetailTile
                              label="Bank Street Address"
                              value={emp.bankAddress}
                              spanFull
                            />
                          )}
                          {isFieldVisible("bankAddress", "bankCountry") && (
                            <DetailTile label="Country" value={emp.bankCountry} />
                          )}
                          {isFieldVisible("bankAddress", "bankState") && (
                            <DetailTile label="State" value={emp.bankState} />
                          )}
                          {isFieldVisible("bankAddress", "bankCity") && (
                            <DetailTile label="City" value={emp.bankCity} />
                          )}
                        </div>
                      )}

                      {sec.key === "rolePortalAccess" && (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {isFieldVisible("rolePortalAccess", "linkedRole") && (
                              <DetailTile
                                label="Assigned Role"
                                value={
                                  emp.linkedRole
                                    ? `${
                                        targetRoleSummary?.label ||
                                        targetDefaults.label
                                      } (${emp.linkedRole})`
                                    : "Not Linked Yet"
                                }
                              />
                            )}
                            {isFieldVisible("rolePortalAccess", "loginEmail") && (
                              <DetailTile
                                label="Portal Login Account"
                                value={
                                  emp.linkedUserEmail
                                    ? `${emp.linkedUserEmail} (${
                                        emp.linkedUserStatus || "ACTIVE"
                                      })`
                                    : "Not Linked"
                                }
                                mono
                              />
                            )}
                            {isFieldVisible(
                              "rolePortalAccess",
                              "allowedOrgIds"
                            ) && (
                              <DetailTile
                                label="Allowed Organizations"
                                value={
                                  targetRoleName === "ADMIN"
                                    ? "All Organizations (Admin)"
                                    : !emp.allowedOrgIds ||
                                      emp.allowedOrgIds.length === 0
                                    ? `${
                                        organizations.find(
                                          (o) => o.id === emp.organizationId
                                        )?.brandName ||
                                        emp.company ||
                                        "Assigned Organization"
                                      } (Single Org)`
                                    : emp.allowedOrgIds
                                        .map(
                                          (oid) =>
                                            organizations.find((o) => o.id === oid)
                                              ?.brandName || oid
                                        )
                                        .join(", ")
                                }
                              />
                            )}
                          </div>

                          {isFieldVisible(
                            "rolePortalAccess",
                            "permissionsOverview"
                          ) && (
                            <EmployeeRoleAccessOverview
                              roleName={targetRoleName}
                              roleLabel={
                                targetRoleSummary?.label || targetDefaults.label
                              }
                              isContractRole={
                                targetRoleSummary?.isContractBased ??
                                Boolean(emp.isContractBased)
                              }
                              moduleAccess={
                                targetRoleSummary?.moduleAccess ||
                                targetDefaults.moduleAccess
                              }
                              profileAccess={
                                targetRoleSummary?.profileAccess ||
                                targetDefaults.profileAccess
                              }
                              documentAccess={
                                targetRoleSummary?.documentAccess ||
                                targetDefaults.documentAccess
                              }
                              policyAccess={
                                targetRoleSummary?.policyAccess ||
                                targetDefaults.policyAccess
                              }
                              canConfigureRoles={!isReadOnly}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
