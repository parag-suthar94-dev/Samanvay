"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { Search, CornerDownLeft } from "lucide-react";
import { SIDEBAR_NAVIGATION } from "@/lib/navigation";
import { useWorkspaceSession } from "@/components/AppShell";
import {
  canRequestOnRoute,
  canWriteOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";

type Entry = {
  key: string;
  group: string;
  title: string;
  subtitle?: string;
  href: string;
};

type ApiItem = { id: string; title: string; subtitle?: string; href: string };
type ApiResult = {
  employees: ApiItem[];
  invoices: ApiItem[];
  expenses: ApiItem[];
  stock: ApiItem[];
};

const RECENT_KEY = "samanvay.palette.recent";
const SETTINGS_TABS = [
  ["organization", "Organization Details & Logo"],
  ["datetime", "Date & Time Format"],
  ["users", "Users & Invites"],
  ["module-access", "Role Module Access"],
  ["profile-access", "Employee Profile Access"],
  ["documents-policies", "Documents, TDS & Policies Access"],
];

function fuzzy(text: string, q: string): number {
  const t = text.toLowerCase();
  const query = q.toLowerCase().trim();
  if (!query) return 1;
  const idx = t.indexOf(query);
  if (idx >= 0) return 100 - idx;
  let ti = 0;
  for (const ch of query) {
    ti = t.indexOf(ch, ti);
    if (ti < 0) return 0;
    ti++;
  }
  return 1;
}

export function CommandPaletteButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Open quick jump search"
      aria-keyshortcuts="Control+K Meta+K"
      title="Quick Jump (⌘K / Ctrl+K)"
      className="no-print h-7 px-2 py-1 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 text-slate-700 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
    >
      <Search className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden sm:inline">Search</span>
      <kbd className="hidden lg:inline ml-1 px-1 rounded bg-slate-100 text-[10px] text-slate-500 font-sans">
        ⌘K
      </kbd>
    </button>
  );
}

export default function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { loaded, user, moduleAccess, canManageAccess, isFullAccess } =
    useWorkspaceSession();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [active, setActive] = useState(0);
  const [live, setLive] = useState<ApiResult | null>(null);
  const [recent, setRecent] = useState<Entry[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const role = user?.role;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setDebounced("");
    setLive(null);
    setActive(0);
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"));
    } catch {
      setRecent([]);
    }
    const prev = document.activeElement as HTMLElement | null;
    setTimeout(() => inputRef.current?.focus(), 0);
    return () => prev?.focus?.();
  }, [open]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open || debounced.length < 2) {
      setLive(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(debounced)}`,
          { cache: "no-store" }
        );
        const data = res.ok ? ((await res.json()) as ApiResult) : null;
        if (!cancelled) {
          setLive(data);
        }
      } catch {
        // Ignore transient fetch errors on rapid typing or unmount
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  const staticEntries = useMemo<Entry[]>(() => {
    if (!loaded) return [];
    const out: Entry[] = [];
    for (const sec of SIDEBAR_NAVIGATION) {
      if (!sec.subItems?.length) {
        out.push({
          key: `p:${sec.id}`,
          group: "Pages & tabs",
          title: sec.label,
          href: sec.basePath,
        });
        continue;
      }
      for (const sub of sec.subItems) {
        if (getSubItemAccess(moduleAccess, sec.id, sub.id, role) === "NONE")
          continue;
        out.push({
          key: `p:${sec.id}:${sub.id}`,
          group: "Pages & tabs",
          title: sub.label,
          subtitle: sec.label,
          href: sub.href,
        });
      }
    }
    out.push({
      key: "p:my-profile",
      group: "Pages & tabs",
      title: "My Profile",
      href: "/my-profile",
    });
    if (canManageAccess) {
      for (const [id, label] of SETTINGS_TABS) {
        out.push({
          key: `s:${id}`,
          group: "Pages & tabs",
          title: label,
          subtitle: "Settings",
          href: `/settings?tab=${id}`,
        });
      }
    }
    const acc = (s: string, t: string) =>
      getSubItemAccess(moduleAccess, s, t, role);
    const actions: Entry[] = [
      {
        key: "a:profile",
        group: "Quick actions",
        title: "My Profile",
        href: "/my-profile",
      },
    ];
    if (canWriteOnRoute(acc("invoices", "generator")))
      actions.push({
        key: "a:invoice",
        group: "Quick actions",
        title: "Create Tax Invoice",
        href: "/invoices?tab=generator",
      });
    if (canWriteOnRoute(acc("stock", "expenses")))
      actions.push({
        key: "a:expense",
        group: "Quick actions",
        title: "Add Expense",
        href: "/stock?tab=expenses",
      });
    const myLeave = acc("attendance", "my-leave-requests");
    const allLeave = acc("attendance", "leave-requests");
    if (canRequestOnRoute(myLeave) || canRequestOnRoute(allLeave))
      actions.push({
        key: "a:leave",
        group: "Quick actions",
        title: "Request Leave",
        href: canWriteOnRoute(allLeave)
          ? "/attendance?tab=leave-requests"
          : "/attendance?tab=my-leave-requests",
      });
    return [...actions, ...out];
  }, [loaded, moduleAccess, role, canManageAccess]);

  const entries = useMemo<Entry[]>(() => {
    const q = query.trim();
    if (!q) return recent.length ? recent.map((r) => ({ ...r, group: "Recent" })) : staticEntries.filter((e) => e.group === "Quick actions");
    const scored = staticEntries
      .map((e) => ({
        e,
        s: Math.max(fuzzy(e.title, q), fuzzy(`${e.subtitle || ""} ${e.title}`, q) * 0.9),
      }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    const actions = scored.filter((x) => x.e.group === "Quick actions").slice(0, 4).map((x) => x.e);
    const pages = scored.filter((x) => x.e.group === "Pages & tabs").slice(0, 8).map((x) => x.e);
    const liveEntries: Entry[] = [];
    const add = (label: string, items?: ApiItem[]) =>
      (items || []).forEach((i) =>
        liveEntries.push({
          key: `l:${label}:${i.id}`,
          group: label,
          title: i.title,
          subtitle: i.subtitle,
          href: !isFullAccess && label === "Employees" ? "/my-profile" : i.href,
        })
      );
    add("Employees", live?.employees);
    add("Invoices", live?.invoices);
    add("Expenses", live?.expenses);
    add("Stock items", live?.stock);
    return [...actions, ...pages, ...liveEntries];
  }, [query, staticEntries, recent, live, isFullAccess]);

  useEffect(() => setActive(0), [query, live]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = useCallback(
    (e: Entry) => {
      try {
        const next = [e, ...recent.filter((r) => r.key !== e.key)]
          .slice(0, 5)
          .map((r) => ({ ...r, group: r.group === "Recent" ? "Recent" : r.group }));
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
      onClose();
      router.push(e.href);
    },
    [recent, onClose, router]
  );

  const onKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      onClose();
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setActive((a) => Math.min(a + 1, entries.length - 1));
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      if (entries[active]) choose(entries[active]);
    } else if (ev.key === "Tab") {
      // focus trap: keep focus on the input
      ev.preventDefault();
      inputRef.current?.focus();
    }
  };

  if (!open) return null;

  let lastGroup = "";
  return (
    <div
      className="no-print fixed inset-0 z-[100] flex items-start justify-center bg-slate-900/40 px-4 pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Quick Jump"
        onKeyDown={onKeyDown}
        className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2 px-4 border-b border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-listbox"
            aria-autocomplete="list"
            aria-label="Search pages, actions, employees, invoices and expenses"
            aria-activedescendant={entries[active] ? `cmdk-opt-${active}` : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value.slice(0, 80))}
            placeholder="Jump to a page, employee, invoice, expense…"
            className="flex-1 h-12 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="text-[10px] text-slate-400 border border-slate-200 rounded px-1">Esc</kbd>
        </div>
        <div
          ref={listRef}
          id="cmdk-listbox"
          role="listbox"
          aria-label="Results"
          className="max-h-[50vh] overflow-y-auto py-1"
        >
          {entries.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-slate-500">
              No results
            </div>
          )}
          {entries.map((e, i) => {
            const showHeader = e.group !== lastGroup;
            lastGroup = e.group;
            return (
              <React.Fragment key={`${e.key}-${i}`}>
                {showHeader && (
                  <div
                    role="presentation"
                    className="px-4 pt-2 pb-1 text-[10px] uppercase tracking-wider font-bold text-slate-400"
                  >
                    {e.group}
                  </div>
                )}
                <div
                  id={`cmdk-opt-${i}`}
                  data-idx={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(e)}
                  className={`mx-1 px-3 py-2 rounded-lg flex items-center gap-2 cursor-pointer text-sm ${
                    i === active ? "bg-indigo-50 text-indigo-900" : "text-slate-700"
                  }`}
                >
                  <span className="font-medium truncate">{e.title}</span>
                  {e.subtitle && (
                    <span className="text-xs text-slate-500 truncate">{e.subtitle}</span>
                  )}
                  {i === active && (
                    <CornerDownLeft className="w-3.5 h-3.5 ml-auto shrink-0 text-indigo-500" />
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
