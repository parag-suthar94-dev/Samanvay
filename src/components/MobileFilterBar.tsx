"use client";

import React, { useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

export interface MobileFilterBarProps {
  searchSlot: React.ReactNode;
  primaryActionSlot?: React.ReactNode;
  activeFilterCount?: number;
  children: React.ReactNode;
  className?: string;
}

export default function MobileFilterBar({
  searchSlot,
  primaryActionSlot,
  activeFilterCount = 0,
  children,
  className = "",
}: MobileFilterBarProps) {
  const [open, setOpen] = useState(false);
  const hasActiveFilters = activeFilterCount > 0;

  return (
    <div className={`flex flex-col gap-2.5 ${className}`.trim()}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">{searchSlot}</div>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className={`sm:hidden inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
            hasActiveFilters || open
              ? "border-indigo-200 bg-indigo-50 text-indigo-700"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filters</span>
          {hasActiveFilters ? (
            <span className="inline-flex min-w-4.5 items-center justify-center rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
              {activeFilterCount}
            </span>
          ) : null}
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {primaryActionSlot ? (
          <div className="shrink-0">{primaryActionSlot}</div>
        ) : null}
      </div>

      <div
        className={
          open
            ? "flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 p-3 shadow-xs transition-all sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none"
            : "hidden sm:flex sm:flex-wrap sm:items-center sm:gap-2"
        }
      >
        {children}
      </div>
    </div>
  );
}
