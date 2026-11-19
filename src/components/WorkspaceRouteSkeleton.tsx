"use client";

import React from "react";
import { usePathname } from "next/navigation";

const STANDALONE_ROUTES = [
  "/login",
  "/demo-control",
  "/repo-share",
  "/accept-invite",
  "/verify-email",
  "/reset-password",
];

/**
 * Clean shimmer card skeleton for lazily loaded sub-tab panels.
 */
export function WorkspacePanelSkeleton() {
  return (
    <div
      data-testid="workspace-panel-skeleton"
      aria-busy="true"
      aria-live="polite"
      className="space-y-4 opspulse-page-enter"
    >
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-5 w-48 rounded-lg bg-slate-200/80 animate-pulse" />
            <div className="h-3.5 w-72 max-w-full rounded-md bg-slate-100 animate-pulse" />
          </div>
          <div className="h-9 w-36 rounded-xl bg-slate-100 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="h-20 rounded-xl bg-slate-100/90 animate-pulse" />
          <div className="h-20 rounded-xl bg-slate-100/90 animate-pulse" />
          <div className="h-20 rounded-xl bg-slate-100/90 animate-pulse" />
        </div>
        <div className="space-y-2.5 pt-2">
          <div className="h-10 rounded-xl bg-slate-100/80 animate-pulse" />
          <div className="h-10 rounded-xl bg-slate-100/70 animate-pulse" />
          <div className="h-10 rounded-xl bg-slate-100/60 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

/**
 * Layout-matched route transition skeleton used by App Router loading.tsx boundaries
 * so module navigation feels instant and fluid while Next.js streams or compiles segments.
 */
export default function WorkspaceRouteSkeleton() {
  const pathname = usePathname() || "";
  const isStandalone = STANDALONE_ROUTES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isStandalone) {
    return (
      <div
        data-testid="workspace-route-skeleton"
        aria-busy="true"
        aria-live="polite"
        className="min-h-screen flex items-center justify-center p-6 bg-slate-50"
      >
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200/90 shadow-xs p-8 space-y-5 opspulse-page-enter">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-200/80 animate-pulse shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-4 w-36 rounded-md bg-slate-200/80 animate-pulse" />
              <div className="h-3 w-48 rounded-md bg-slate-100 animate-pulse" />
            </div>
          </div>
          <div className="space-y-3 pt-2">
            <div className="h-11 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-11 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-11 rounded-xl bg-indigo-100/70 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="workspace-route-skeleton"
      aria-busy="true"
      aria-live="polite"
      className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6 opspulse-page-enter"
    >
      {/* Page Title & Actions Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-xl bg-slate-200/80 animate-pulse" />
          <div className="h-4 w-88 max-w-full rounded-lg bg-slate-200/60 animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-28 rounded-xl bg-slate-200/70 animate-pulse" />
          <div className="h-9 w-32 rounded-xl bg-indigo-100/80 animate-pulse" />
        </div>
      </div>

      {/* Sub-Tabs Bar Skeleton */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 shadow-2xs flex items-center gap-1.5 overflow-hidden">
        <div className="h-8 w-28 rounded-xl bg-slate-200/80 animate-pulse" />
        <div className="h-8 w-32 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-8 w-28 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-8 w-24 rounded-xl bg-slate-100 animate-pulse hidden sm:block" />
      </div>

      {/* KPI Row Skeleton */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-3"
          >
            <div className="h-3.5 w-24 rounded bg-slate-200/70 animate-pulse" />
            <div className="h-7 w-20 rounded-lg bg-slate-200/90 animate-pulse" />
            <div className="h-3 w-32 rounded bg-slate-100 animate-pulse" />
          </div>
        ))}
      </div>

      {/* Primary Table / Content Card Skeleton */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="h-5 w-44 rounded-lg bg-slate-200/80 animate-pulse" />
          <div className="h-9 w-52 rounded-xl bg-slate-100 animate-pulse" />
        </div>
        <div className="space-y-2.5">
          {[0, 1, 2, 3, 4].map((rowIdx) => (
            <div
              key={rowIdx}
              className="h-12 rounded-xl bg-slate-100/80 animate-pulse"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
