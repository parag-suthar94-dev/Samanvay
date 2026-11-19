"use client";

import React from "react";
import Link from "next/link";
import {
  DOCUMENT_CATEGORIES,
  EMPLOYEE_PROFILE_SECTIONS,
  formatAccessLevelLabel,
  hasAnyAllDataAccess,
  MODULE_REGISTRY,
  type AccessLevel,
  type DocumentAccessConfig,
  type ModuleAccessMap,
  type PolicyAccessLevel,
  type ProfileAccessMap,
} from "@/lib/rbac";
import { Eye, EyeOff, FileCheck2, Lock, Settings, ShieldCheck } from "lucide-react";

export function EmployeeRoleAccessOverview({
  roleName,
  roleLabel,
  isContractRole,
  moduleAccess,
  profileAccess,
  documentAccess,
  policyAccess,
  canConfigureRoles = false,
}: {
  roleName: string;
  roleLabel?: string;
  isContractRole?: boolean;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess: DocumentAccessConfig;
  policyAccess: PolicyAccessLevel;
  canConfigureRoles?: boolean;
}) {
  const isAdminOrMgr =
    roleName.toUpperCase() === "ADMIN" || roleName.toUpperCase() === "MANAGER";

  const visibleModules = MODULE_REGISTRY.filter((m) => {
    if (isAdminOrMgr) return true;
    return (moduleAccess[m.id] || "NONE") !== "NONE";
  });

  const hiddenModuleCount = MODULE_REGISTRY.length - visibleModules.length;

  const docViewCount = DOCUMENT_CATEGORIES.filter(
    (c) => isAdminOrMgr || documentAccess?.categories?.[c.key]?.view
  ).length;
  const docDownloadCount = DOCUMENT_CATEGORIES.filter(
    (c) => isAdminOrMgr || documentAccess?.categories?.[c.key]?.download
  ).length;

  const hasAllData =
    isAdminOrMgr || hasAnyAllDataAccess(moduleAccess, roleName);

  return (
    <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/35 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-950">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <span>
              What Role &ldquo;{roleLabel || roleName}&rdquo; ({roleName}) Can See &amp; Do
            </span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              hasAllData
                ? "bg-sky-100 text-sky-800 border-sky-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            {hasAllData ? "All Data in Assigned Org" : "Own Data Only"}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              isContractRole
                ? "bg-indigo-100 text-indigo-800 border border-indigo-200"
                : "bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            {isContractRole ? "Contract Salary Mode" : "Salary Breakdown Mode"}
          </span>
        </div>

        {canConfigureRoles && (
          <Link
            href="/settings?tab=profile-access"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-[11px] font-semibold"
          >
            <Settings className="w-3 h-3" />
            <span>Configure Role Permissions</span>
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Modules Permitted */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Portal Modules ({visibleModules.length}/{MODULE_REGISTRY.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visibleModules.map((m) => {
              const lvl: AccessLevel = isAdminOrMgr
                ? "WRITE_ALL"
                : moduleAccess[m.id] || "NONE";
              const cls =
                lvl === "WRITE_ALL"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : lvl === "WRITE"
                  ? "bg-teal-50 text-teal-800 border-teal-200"
                  : lvl === "REQUEST"
                  ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                  : lvl === "READ_ALL"
                  ? "bg-sky-50 text-sky-800 border-sky-200"
                  : "bg-amber-50 text-amber-800 border-amber-200";
              return (
                <span
                  key={m.id}
                  className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold ${cls}`}
                >
                  {m.label} ({formatAccessLevelLabel(lvl)})
                </span>
              );
            })}
            {hiddenModuleCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-semibold">
                +{hiddenModuleCount} Hidden
              </span>
            )}
          </div>
        </div>

        {/* Employee Profile Sections */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Profile Visibility &amp; Edit Rules
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-0.5">
            {EMPLOYEE_PROFILE_SECTIONS.map((sec) => {
              const lvl =
                roleName.toUpperCase() === "ADMIN"
                  ? "WRITE"
                  : profileAccess?.[sec.key] || "READ";
              const overrideCount =
                roleName.toUpperCase() === "ADMIN" || lvl === "HIDDEN"
                  ? 0
                  : sec.fieldDefs.filter((fd) => {
                      const k = `${sec.key}:${fd.key}` as keyof ProfileAccessMap;
                      const ov = profileAccess?.[k];
                      return ov && ov !== lvl;
                    }).length;
              const cls =
                lvl === "WRITE"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : lvl === "READ"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-slate-100 text-slate-500 border-slate-200 line-through";
              return (
                <span
                  key={sec.key}
                  className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 ${cls}`}
                >
                  {lvl === "HIDDEN" ? (
                    <EyeOff className="w-2.5 h-2.5" />
                  ) : (
                    <Eye className="w-2.5 h-2.5" />
                  )}
                  <span>{sec.title.split("—")[0].trim()}</span>
                  {overrideCount > 0 && (
                    <span className="px-1 rounded bg-white/80 text-indigo-700 font-bold">
                      {overrideCount} custom
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        </div>

        {/* Documents & Organization Policies */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-3 space-y-2 text-[11px]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <FileCheck2 className="w-3.5 h-3.5 text-indigo-500" />
            <span>Documents &amp; Policies</span>
          </div>
          <div className="space-y-1.5 text-slate-700">
            <div className="flex items-center justify-between">
              <span>Document Vault Module:</span>
              <b className="text-slate-900">
                {isAdminOrMgr || documentAccess?.canViewModule
                  ? "Allowed"
                  : "Hidden"}
              </b>
            </div>
            <div className="flex items-center justify-between">
              <span>Upload / E-Sign:</span>
              <b className="text-slate-900">
                {isAdminOrMgr || documentAccess?.canUploadOwn ? "Upload" : "No Upload"}{" "}
                • {isAdminOrMgr || documentAccess?.canESign ? "E-Sign" : "No E-Sign"}
              </b>
            </div>
            <div className="flex items-center justify-between">
              <span>Categories View / PDF DL:</span>
              <b className="text-slate-900">
                {docViewCount}/{DOCUMENT_CATEGORIES.length} View • {docDownloadCount} DL
              </b>
            </div>
            <div className="flex items-center justify-between">
              <span>Organization Policies:</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  policyAccess === "WRITE" || isAdminOrMgr
                    ? "bg-emerald-100 text-emerald-800"
                    : policyAccess === "READ"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {isAdminOrMgr
                  ? "Read & Write"
                  : policyAccess === "WRITE"
                  ? "Read & Write"
                  : policyAccess === "READ"
                  ? "Read Only"
                  : "Hidden"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {!isAdminOrMgr && (
        <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-amber-600 shrink-0" />
          <span>
            Edits submitted by non-Admin/Manager roles in permitted profile sections go
            through Admin / Manager approval before taking effect.
          </span>
        </div>
      )}
    </div>
  );
}
