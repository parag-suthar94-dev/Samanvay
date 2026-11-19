"use client";

import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SIDEBAR_NAVIGATION } from "@/lib/navigation";
import { useWorkspaceSession } from "@/components/AppShell";
import { getSubItemAccess, isReadOnlyAccess } from "@/lib/rbac";

interface Props {
  sectionId: string;
  activeTab: string;
}

export function useResolvedSubTab(
  sectionId: string,
  fallbackTab: string
): string {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const {
    loaded,
    user,
    moduleAccess,
    hasPendingNav,
    optimisticPathname,
    optimisticTab,
  } = useWorkspaceSession();

  const section = SIDEBAR_NAVIGATION.find((s) => s.id === sectionId);
  if (
    section &&
    hasPendingNav &&
    optimisticPathname === section.basePath &&
    optimisticTab
  ) {
    return optimisticTab;
  }

  if (rawTab) {
    return rawTab;
  }
  if (!loaded) {
    return fallbackTab;
  }

  if (!section?.subItems || section.subItems.length === 0) {
    return fallbackTab;
  }

  const firstPermitted = section.subItems.find(
    (sub) =>
      getSubItemAccess(moduleAccess, sectionId, sub.id, user?.role) !== "NONE"
  );
  return firstPermitted ? firstPermitted.id : fallbackTab;
}

export default function SectionSubTabs({ sectionId, activeTab }: Props) {
  const router = useRouter();
  const {
    loaded,
    user,
    moduleAccess,
    hasPendingNav,
    optimisticPathname,
    optimisticTab,
  } = useWorkspaceSession();
  const section = SIDEBAR_NAVIGATION.find((s) => s.id === sectionId);
  if (!section || !section.subItems || section.subItems.length === 0) {
    return null;
  }

  if (!loaded) {
    return (
      <div
        aria-hidden="true"
        className="no-print bg-white rounded-2xl border border-slate-200/80 p-1.5 shadow-2xs min-h-[46px] flex items-center gap-1.5"
      >
        <div className="h-8 w-28 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-8 w-28 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-8 w-24 rounded-xl bg-slate-100 animate-pulse hidden sm:block" />
      </div>
    );
  }

  const visibleItems = section.subItems.filter(
    (sub) =>
      getSubItemAccess(moduleAccess, sectionId, sub.id, user?.role) !== "NONE"
  );

  if (visibleItems.length === 0) {
    return null;
  }

  const effectiveActiveTab =
    hasPendingNav && optimisticPathname === section.basePath && optimisticTab
      ? optimisticTab
      : activeTab;

  return (
    <div className="no-print bg-white rounded-2xl border border-slate-200/80 p-1.5 shadow-2xs flex flex-wrap gap-1">
      {visibleItems.map((sub) => {
        const isActive = sub.id === effectiveActiveTab;
        const access = getSubItemAccess(
          moduleAccess,
          sectionId,
          sub.id,
          user?.role
        );
        return (
          <Link
            key={sub.id}
            href={sub.href}
            onMouseEnter={() => router.prefetch(sub.href)}
            onFocus={() => router.prefetch(sub.href)}
            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition flex items-center gap-1.5 ${
              isActive
                ? "bg-slate-900 text-white shadow-2xs font-semibold"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <span>{sub.label}</span>
            {isReadOnlyAccess(access) && (
              <span
                className={`text-[9px] uppercase font-bold px-1.5 py-0.2 rounded ${
                  isActive
                    ? access === "READ_ALL"
                      ? "bg-sky-400/25 text-sky-200"
                      : "bg-amber-400/20 text-amber-200"
                    : access === "READ_ALL"
                    ? "bg-sky-50 text-sky-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {access === "READ_ALL" ? "Read (All)" : "Read"}
              </span>
            )}
            {access === "REQUEST" && (
              <span
                className={`text-[9px] uppercase font-bold px-1.5 py-0.2 rounded ${
                  isActive
                    ? "bg-indigo-400/25 text-indigo-200"
                    : "bg-indigo-50 text-indigo-700"
                }`}
              >
                Req
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
