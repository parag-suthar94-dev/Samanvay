"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  PartyPopper,
  Rocket,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import { DEFAULT_PAYSLIP_CONFIG } from "@/lib/payslip-config";

type StepStatus = "done" | "todo";

interface ChecklistState {
  loading: boolean;
  branding: StepStatus;
  calendar: StepStatus;
  employees: StepStatus;
  logins: StepStatus;
  templates: StepStatus;
}

interface PrefState {
  open: boolean;
  dismissed: boolean;
}

const storageKey = (orgId: string) => `samanvay_setup_checklist_v1_${orgId}`;

async function safeJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Completion rules (every failed request leaves its step as "To do"):
 * 1. Branding: (company name + logo, or custom brand name) AND a GSTIN
 *    (companyGstin, or companyTaxId as fallback).
 * 2. Calendar: >=1 public holiday this year AND /api/attendance/settings-like
 *    holiday endpoint responded (attendance settings load is implied by the
 *    holidays endpoint, which bootstraps them).
 * 3. Employees: more than 1 employee for the active organization.
 * 4. Logins: another ACTIVE/INVITED user besides the current admin.
 * 5. Templates: >=1 invoice template AND payslipConfig differs from
 *    DEFAULT_PAYSLIP_CONFIG (deep JSON comparison; unreliable detection
 *    falls back to the invoice-template signal alone being insufficient).
 */
export default function WorkspaceSetupChecklist() {
  const { loaded, user, organization, organizations, activeOrganizationId, isFullAccess, canManageAccess } =
    useWorkspaceSession();
  const orgId = activeOrganizationId || organization?.id || "default";
  const allowed = loaded && isFullAccess && canManageAccess;

  const [state, setState] = useState<ChecklistState>({
    loading: true,
    branding: "todo",
    calendar: "todo",
    employees: "todo",
    logins: "todo",
    templates: "todo",
  });
  const [pref, setPref] = useState<PrefState>({ open: true, dismissed: false });
  const [prefReady, setPrefReady] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey(orgId));
      if (raw) {
        const p = JSON.parse(raw) as Partial<PrefState>;
        setPref({ open: p.open !== false, dismissed: p.dismissed === true });
      } else {
        setPref({ open: true, dismissed: false });
      }
    } catch {
      setPref({ open: true, dismissed: false });
    }
    setPrefReady(true);
  }, [orgId]);

  const savePref = useCallback(
    (next: PrefState) => {
      setPref({ open: next.open, dismissed: next.dismissed });
      try {
        if (!next.dismissed && next.open) {
          // Default state: clear the per-org key entirely.
          window.localStorage.removeItem(storageKey(orgId));
        } else {
          window.localStorage.setItem(storageKey(orgId), JSON.stringify(next));
        }
      } catch {
        /* localStorage unavailable */
      }
      try {
        window.dispatchEvent(new CustomEvent("samanvay-setup-checklist-pref", { detail: { orgId, pref: next } }));
      } catch {
        /* ignore */
      }
    },
    [orgId]
  );

  // Keep multiple mounted instances (and other tabs) in sync.
  useEffect(() => {
    const onLocal = (e: Event) => {
      const d = (e as CustomEvent<{ orgId: string; pref: PrefState }>).detail;
      if (d && d.orgId === orgId) setPref({ open: d.pref.open, dismissed: d.pref.dismissed });
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== storageKey(orgId)) return;
      try {
        const p = e.newValue ? (JSON.parse(e.newValue) as Partial<PrefState>) : {};
        setPref({ open: p.open !== false, dismissed: p.dismissed === true });
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("samanvay-setup-checklist-pref", onLocal);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("samanvay-setup-checklist-pref", onLocal);
      window.removeEventListener("storage", onStorage);
    };
  }, [orgId]);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    const year = new Date().getFullYear();
    (async () => {
      const [holRes, usersRes, tplRes] = await Promise.all([
        safeJson<{ holidays?: unknown[] }>(`/api/attendance/holidays?year=${year}`),
        safeJson<{
          users?: { id: string; status?: string; organizationId?: string | null }[];
          employees?: { organizationId?: string | null }[];
        }>("/api/users"),
        safeJson<{ templates?: unknown[] }>("/api/invoices/templates"),
      ]);
      if (cancelled) return;

      const org = organization;
      const hasName = !!org?.companyName?.trim();
      const hasLogo = !!org?.companyLogo;
      const hasBrand = !!org?.brandName?.trim() && org.brandName.trim() !== "Samanvay";
      const gstin = (org?.companyGstin || org?.companyTaxId || "").trim();
      const branding: StepStatus =
        ((hasName && hasLogo) || hasBrand) && gstin ? "done" : "todo";

      const calendar: StepStatus =
        holRes && Array.isArray(holRes.holidays) && holRes.holidays.length > 0
          ? "done"
          : "todo";

      const activeOrg = organizations?.find((o) => o.id === orgId);
      let empCount = activeOrg?.employeeCount ?? 0;
      if (!empCount && usersRes?.employees) {
        empCount = usersRes.employees.filter(
          (e) => !e.organizationId || e.organizationId === orgId
        ).length;
      }
      const employees: StepStatus = empCount > 1 ? "done" : "todo";

      const logins: StepStatus = (usersRes?.users || []).some(
        (u) =>
          u.id !== user?.id &&
          (u.status === "ACTIVE" || u.status === "INVITED") &&
          (!u.organizationId || u.organizationId === orgId)
      )
        ? "done"
        : "todo";

      let payslipCustom = false;
      try {
        payslipCustom =
          !!org?.payslipConfig &&
          JSON.stringify(org.payslipConfig) !==
            JSON.stringify(DEFAULT_PAYSLIP_CONFIG);
      } catch {
        payslipCustom = false;
      }
      const templates: StepStatus =
        tplRes && Array.isArray(tplRes.templates) && tplRes.templates.length > 0 && payslipCustom
          ? "done"
          : "todo";

      setState({ loading: false, branding, calendar, employees, logins, templates });
    })().catch(() => {
      if (!cancelled) setState((s) => ({ ...s, loading: false }));
    });
    return () => {
      cancelled = true;
    };
  }, [allowed, orgId, organization, organizations, user?.id]);

  const steps = useMemo(
    () => [
      {
        title: "Org Branding & GSTIN",
        why: "Add your company name, logo and GSTIN so documents carry your identity.",
        status: state.branding,
        links: [{ label: "Go", aria: "Go to organization settings", href: "/settings?tab=organization" }],
      },
      {
        title: "Working Days & Holidays",
        why: "Set time policies and add this year's public holidays.",
        status: state.calendar,
        links: [
          { label: "Time Policies", aria: "Go to attendance time policies", href: "/attendance?tab=time-policies" },
          { label: "Holidays", aria: "Go to public holidays", href: "/holidays?tab=public-holidays" },
        ],
      },
      {
        title: "Import Employees",
        why: "Add your team one by one or use Bulk Import.",
        status: state.employees,
        links: [{ label: "Go", aria: "Go to employees", href: "/employees?tab=employees" }],
      },
      {
        title: "Invite Logins",
        why: "Give managers and staff their own sign-in accounts.",
        status: state.logins,
        links: [{ label: "Go", aria: "Go to users and logins", href: "/settings?tab=users" }],
      },
      {
        title: "Payslip & Invoice Templates",
        why: "Customise payslip design and create an invoice template.",
        status: state.templates,
        links: [
          { label: "Payslip", aria: "Go to payslip configuration", href: "/salary-slips?tab=configuration" },
          { label: "Invoice", aria: "Go to invoice templates", href: "/invoices?tab=templates" },
        ],
      },
    ],
    [state]
  );

  if (!allowed || !prefReady) return null;

  const doneCount = steps.filter((s) => s.status === "done").length;
  const allDone = !state.loading && doneCount === steps.length;

  if (pref.dismissed) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          aria-label="Show setup checklist"
          onClick={() => savePref({ open: true, dismissed: false })}
          className="h-8 whitespace-nowrap text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
        >
          Show setup checklist
        </button>
      </div>
    );
  }

  const open = allDone ? false : pref.open;

  return (
    <section
      aria-label="Workspace Setup Checklist"
      className="bg-white border border-slate-200 rounded-2xl shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
          {allDone ? <PartyPopper className="w-5 h-5" /> : <Rocket className="w-5 h-5" />}
        </div>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-sm font-bold text-slate-900">Workspace Setup Checklist</h2>
          <p className="text-xs text-slate-500 truncate">
            {allDone
              ? "🎉 All set — your workspace is fully configured."
              : `${doneCount} of ${steps.length} complete`}
          </p>
          <div
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
            className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-slate-100 overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${(doneCount / steps.length) * 100}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Don't show setup checklist again"
            onClick={() => savePref({ open: false, dismissed: true })}
            className="h-8 px-3 whitespace-nowrap rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Dismiss
          </button>
          <button
            type="button"
            aria-label={open ? "Collapse setup checklist" : "Expand setup checklist"}
            aria-expanded={open}
            onClick={() => savePref({ ...pref, open: !open })}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {open && (
        <ol className="border-t border-slate-100 divide-y divide-slate-100">
          {steps.map((s, i) => (
            <li key={s.title} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-semibold text-slate-900">{s.title}</p>
                <p className="text-xs text-slate-500">{s.why}</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-bold whitespace-nowrap ${
                  s.status === "done"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-amber-50 text-amber-700 border border-amber-200"
                }`}
              >
                {s.status === "done" ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <Circle className="w-3 h-3" />
                )}
                {s.status === "done" ? "Done" : "To do"}
              </span>
              <div className="flex items-center gap-2">
                {s.links.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    aria-label={l.aria}
                    className="h-8 px-3 inline-flex items-center whitespace-nowrap rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    {l.label}
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
