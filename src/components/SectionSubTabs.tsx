"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
    <OverflowTabBar
      items={visibleItems.map((sub) => ({
        ...sub,
        access: getSubItemAccess(moduleAccess, sectionId, sub.id, user?.role),
      }))}
      activeId={effectiveActiveTab}
      onPrefetch={(href) => router.prefetch(href)}
    />
  );
}

type BarItem = {
  id: string;
  label: string;
  href: string;
  access: string;
};

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function Badges({
  access,
  isActive,
}: {
  access: string;
  isActive: boolean;
}) {
  return (
    <>
      {isReadOnlyAccess(access as never) && (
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
    </>
  );
}

const TAB_CLASS = (isActive: boolean) =>
  `h-8 px-3 rounded-xl text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition flex items-center gap-1.5 ${
    isActive
      ? "bg-slate-900 text-white shadow-2xs font-semibold"
      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
  }`;

function OverflowTabBar({
  items,
  activeId,
  onPrefetch,
}: {
  items: BarItem[];
  activeId: string;
  onPrefetch: (href: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState<number | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [open, setOpen] = useState(false);
  const key = items.map((i) => `${i.id}:${i.access}:${i.label}`).join("|");

  const recompute = useCallback(() => {
    const wrap = wrapRef.current;
    const measure = measureRef.current;
    if (!wrap || !measure) return;
    const avail = wrap.clientWidth - 12;
    setNarrow(avail < 480);
    const widths = Array.from(measure.children).map(
      (c) => (c as HTMLElement).offsetWidth
    );
    const gap = 4;
    const total =
      widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, widths.length - 1);
    if (total <= avail) {
      setVisibleCount(items.length);
      return;
    }
    setVisibleCount(-1);
    (wrap as HTMLElement).dataset.avail = String(avail);
    (wrap as HTMLElement).dataset.widths = widths.join(",");
  }, [items.length]);

  useIsoLayoutEffect(() => {
    recompute();
  }, [recompute, key]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => recompute());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [recompute]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Determine which items are shown in the bar.
  let shownIds: Set<string> | null = null; // null = all
  if (visibleCount === -1 && !narrow) {
    const wrap = wrapRef.current;
    const avail = Number(wrap?.dataset.avail || 0);
    const widths = (wrap?.dataset.widths || "").split(",").map(Number);
    const gap = 4;
    const moreW = 88;
    const activeIdx = items.findIndex((i) => i.id === activeId);
    let budget = avail - moreW;
    const chosen = new Set<number>();
    if (activeIdx >= 0 && widths[activeIdx]) {
      chosen.add(activeIdx);
      budget -= widths[activeIdx] + gap;
    }
    for (let i = 0; i < items.length; i++) {
      if (chosen.has(i)) continue;
      const w = (widths[i] || 100) + gap;
      if (w > budget) break;
      budget -= w;
      chosen.add(i);
    }
    shownIds = new Set(Array.from(chosen).map((i) => items[i].id));
  }
  const barItems = shownIds ? items.filter((i) => shownIds!.has(i.id)) : items;
  const moreItems = shownIds ? items.filter((i) => !shownIds!.has(i.id)) : [];

  return (
    <div
      ref={wrapRef}
      className="no-print relative bg-white rounded-2xl border border-slate-200/80 p-1.5 shadow-2xs h-[46px]"
    >
      {/* Off-screen measuring row */}
      <div
        ref={measureRef}
        aria-hidden="true"
        className="absolute left-0 top-0 invisible pointer-events-none flex items-center gap-1 h-0 overflow-hidden"
      >
        {items.map((sub) => (
          <span key={sub.id} className={TAB_CLASS(sub.id === activeId)}>
            <span>{sub.label}</span>
            <Badges access={sub.access} isActive={sub.id === activeId} />
          </span>
        ))}
      </div>
      <div
        className={`flex items-center gap-1 h-full ${
          narrow ? "overflow-x-auto" : "overflow-hidden"
        }`}
      >
        {barItems.map((sub) => {
          const isActive = sub.id === activeId;
          return (
            <Link
              key={sub.id}
              href={sub.href}
              onMouseEnter={() => onPrefetch(sub.href)}
              onFocus={() => onPrefetch(sub.href)}
              className={TAB_CLASS(isActive)}
            >
              <span>{sub.label}</span>
              <Badges access={sub.access} isActive={isActive} />
            </Link>
          );
        })}
        {moreItems.length > 0 && (
          <div ref={moreRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="h-8 px-3 rounded-xl text-xs sm:text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-1 whitespace-nowrap"
            >
              More <span aria-hidden="true">▾</span>
            </button>
            {open && (
              <div
                role="menu"
                className="absolute right-0 top-9 z-50 min-w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
              >
                {moreItems.map((sub) => (
                  <Link
                    key={sub.id}
                    role="menuitem"
                    href={sub.href}
                    onClick={() => setOpen(false)}
                    onMouseEnter={() => onPrefetch(sub.href)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13px] text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <span>{sub.label}</span>
                    <Badges access={sub.access} isActive={false} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
