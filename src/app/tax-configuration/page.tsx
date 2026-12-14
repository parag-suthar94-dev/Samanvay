"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import HrRecordsManager from "@/components/HrRecordsManager";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  calculateIndianIncomeTax,
  INDIAN_TDS_SECTIONS_FY2025_26,
  STANDARD_DEDUCTION_NEW_REGIME,
  STANDARD_DEDUCTION_OLD_REGIME,
  type IndianTaxRegime,
} from "@/lib/indian-tax";
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Landmark,
  Save,
  Sparkles,
} from "lucide-react";

const FILING_STATUS_PRESETS = [
  {
    id: "IN_NEW_2025",
    name: "India — New Tax Regime (FY 2025-26 / FY 2026-27 Default)",
    basedOn: "Taxable Income (Gross - ₹75,000 Std Deduction)",
    appliedTo: "Salaried Full-Time Employees (Section 115BAC)",
    topRate: "30% + Surcharge (max 25%) + 4% Cess",
    stdDeduction: "₹75,000",
    rebateRule:
      "100% Section 87A Rebate (up to ₹60,000) for taxable income ≤ ₹12,00,000 + Section 87A Marginal Relief above ₹12L",
    cess: "4% Health & Education Cess on (Tax + Surcharge)",
    slabs: [
      { band: "₹0 – ₹4,00,000", rate: "0% (Nil)" },
      { band: "₹4,00,001 – ₹8,00,000", rate: "5%" },
      { band: "₹8,00,001 – ₹12,00,000", rate: "10%" },
      { band: "₹12,00,001 – ₹16,00,000", rate: "15%" },
      { band: "₹16,00,001 – ₹20,00,000", rate: "20%" },
      { band: "₹20,00,001 – ₹24,00,000", rate: "25%" },
      { band: "Above ₹24,00,000", rate: "30%" },
    ],
  },
  {
    id: "IN_OLD_2025",
    name: "India — Old Tax Regime (80C / HRA / 80D Exemptions)",
    basedOn: "Taxable Income (Gross - ₹50k Std Ded - Chapter VI-A)",
    appliedTo: "Opted-In Salaried Employees",
    topRate: "30% + Surcharge (max 37%) + 4% Cess",
    stdDeduction: "₹50,000",
    rebateRule:
      "Section 87A Rebate (up to ₹12,500) for taxable income ≤ ₹5,00,000",
    cess: "4% Health & Education Cess on (Tax + Surcharge)",
    slabs: [
      { band: "₹0 – ₹2,50,000", rate: "0% (Nil)" },
      { band: "₹2,50,001 – ₹5,00,000", rate: "5%" },
      { band: "₹5,00,001 – ₹10,00,000", rate: "20%" },
      { band: "Above ₹10,00,000", rate: "30%" },
    ],
  },
  {
    id: "IN_194J_CONSULTANT",
    name: "Flat 10% Professional / Consultant TDS (Section 194J)",
    basedOn: "Gross Professional / Technical Retainer",
    appliedTo: "Contractors & Retainer Consultants",
    topRate: "10% Prof. / 2% Tech.",
    stdDeduction: "₹0 (Threshold ₹50,000 / FY — Finance Act 2025)",
    rebateRule:
      "No Slab Rebate — Deducted at Source u/s 194J(b) 10% or 194J(a) 2%",
    cess: "No Cess/Surcharge on Resident TDS u/s 194J",
    slabs: [
      { band: "Up to ₹50,000 / FY", rate: "0%" },
      { band: "Above ₹50,000 / FY (Technical — 194J(a))", rate: "2% Flat TDS" },
      {
        band: "Above ₹50,000 / FY (Professional — 194J(b))",
        rate: "10% Flat TDS",
      },
    ],
  },
];

const TAX_PREFS_STORAGE_PREFIX = "samanvay:tax-config:";

interface StoredTaxPrefs {
  defaultRegime: "NEW_REGIME" | "OLD_REGIME";
  standardDeduction: string;
  cessPercent: string;
}

function getPrefsStorageKey(orgId: string) {
  return `${TAX_PREFS_STORAGE_PREFIX}${orgId || "default"}`;
}

function TaxConfigurationContent() {
  const searchParams = useSearchParams();
  const { currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const activeTab = searchParams.get("tab") || "income-tax";

  // Expandable Filing Status accordion state
  const [expandedId, setExpandedId] = useState<string>("IN_NEW_2025");
  const [presetMsg, setPresetMsg] = useState("");

  // Live Income Tax Estimator state
  const [annualGross, setAnnualGross] = useState("1285000");
  const [regime, setRegime] = useState<IndianTaxRegime>("NEW");
  const [deductions80C, setDeductions80C] = useState("150000");

  // Tax Configuration settings state
  const [activeOrgId, setActiveOrgId] = useState<string>("");
  const [defaultRegime, setDefaultRegime] = useState<
    "NEW_REGIME" | "OLD_REGIME"
  >("NEW_REGIME");
  const [standardDeduction, setStandardDeduction] = useState(
    String(STANDARD_DEDUCTION_NEW_REGIME)
  );
  const [cessPercent, setCessPercent] = useState("4");
  const [employerTan, setEmployerTan] = useState("");
  const [tanLoading, setTanLoading] = useState(true);
  const [savedMsg, setSavedMsg] = useState("");
  const [saveError, setSaveError] = useState("");

  // Load real organization TAN and persisted tax preferences on mount
  useEffect(() => {
    let cancelled = false;
    async function loadOrgTaxConfig() {
      try {
        const res = await fetch("/api/organization");
        if (!res.ok) return;
        const orgData = await res.json();
        if (cancelled) return;

        const orgId = String(orgData.id || orgData.activeOrganizationId || "");
        setActiveOrgId(orgId);
        setEmployerTan(String(orgData.companyTan || "").toUpperCase());

        try {
          const raw = window.localStorage.getItem(getPrefsStorageKey(orgId));
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<StoredTaxPrefs>;
            if (
              parsed.defaultRegime === "NEW_REGIME" ||
              parsed.defaultRegime === "OLD_REGIME"
            ) {
              setDefaultRegime(parsed.defaultRegime);
            }
            if (
              typeof parsed.standardDeduction === "string" &&
              parsed.standardDeduction !== ""
            ) {
              setStandardDeduction(parsed.standardDeduction);
            }
            if (
              typeof parsed.cessPercent === "string" &&
              parsed.cessPercent !== ""
            ) {
              setCessPercent(parsed.cessPercent);
            }
          }
        } catch {
          // Ignore malformed localStorage entries
        }
      } catch {
        // Keep empty defaults if fetch fails
      } finally {
        if (!cancelled) setTanLoading(false);
      }
    }
    loadOrgTaxConfig();
    return () => {
      cancelled = true;
    };
  }, []);

  const taxPreview = useMemo(() => {
    return calculateIndianIncomeTax({
      annualGross: Math.max(0, Number(annualGross) || 0),
      regime,
      exemptions: regime === "OLD" ? Math.max(0, Number(deductions80C) || 0) : 0,
      isSalaried: true,
    });
  }, [annualGross, regime, deductions80C]);

  async function handleSaveTaxConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg("");
    setSaveError("");

    const normalizedTan = employerTan.trim().toUpperCase();
    const prefs: StoredTaxPrefs = {
      defaultRegime,
      standardDeduction:
        standardDeduction.trim() ||
        String(
          defaultRegime === "NEW_REGIME"
            ? STANDARD_DEDUCTION_NEW_REGIME
            : STANDARD_DEDUCTION_OLD_REGIME
        ),
      cessPercent: cessPercent.trim() || "4",
    };

    try {
      window.localStorage.setItem(
        getPrefsStorageKey(activeOrgId),
        JSON.stringify(prefs)
      );
    } catch {
      // Ignore storage quota errors
    }

    try {
      const res = await fetch("/api/organization", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyTan: normalizedTan }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 || data.pendingApproval) {
        setSavedMsg(
          data.message ||
            "Tax configuration submitted for Admin/Manager approval. Showing last approved TAN until approved."
        );
        const orgRes = await fetch("/api/organization");
        if (orgRes.ok) {
          const orgData = await orgRes.json();
          setEmployerTan(String(orgData.companyTan || "").toUpperCase());
        }
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else if (res.ok) {
        setEmployerTan(normalizedTan);
        setSavedMsg("Tax configuration & Employer TAN saved!");
        setTimeout(() => setSavedMsg(""), 3500);
      } else {
        setSaveError(data.error || "Failed to save tax configuration.");
      }
    } catch {
      setSaveError("Failed to save tax configuration.");
    }
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Tax Configuration
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {isReadOnly
            ? "Your tax regime and the organisation's tax slabs (view only)"
            : "Manage Filing Statuses, Income Tax slabs (New & Old Regime), employee monthly TDS deductions & statutory TAN configuration"}
        </p>
      </div>

      <SectionSubTabs sectionId="tax" activeTab={activeTab} />

      {/* 1. INCOME TAX & FILING STATUSES */}
      {activeTab === "income-tax" && (
        <div className="space-y-6">
          {/* Expandable Filing Statuses Accordion */}
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Filing Statuses & Statutory Tax Brackets
                </h2>
                <p className="text-xs text-slate-500">
                  Expand any filing status to inspect how tax is worked out,
                  standard deductions, rebates, marginal relief & progressive
                  slab bands
                </p>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    const presetPrefs: StoredTaxPrefs = {
                      defaultRegime: "NEW_REGIME",
                      standardDeduction: String(STANDARD_DEDUCTION_NEW_REGIME),
                      cessPercent: "4",
                    };
                    setExpandedId("IN_NEW_2025");
                    setRegime("NEW");
                    setDefaultRegime(presetPrefs.defaultRegime);
                    setStandardDeduction(presetPrefs.standardDeduction);
                    setCessPercent(presetPrefs.cessPercent);
                    try {
                      window.localStorage.setItem(
                        getPrefsStorageKey(activeOrgId),
                        JSON.stringify(presetPrefs)
                      );
                    } catch {
                      // Ignore storage quota errors
                    }
                    setPresetMsg(
                      "India FY 2025-26 / FY 2026-27 preset defaults applied (New Regime, ₹75,000 Standard Deduction, 4% Cess)."
                    );
                    setTimeout(() => setPresetMsg(""), 4000);
                  }}
                  className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Load Country Preset Rules</span>
                </button>
              )}
            </div>

            {presetMsg && (
              <div className="mx-5 mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{presetMsg}</span>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {FILING_STATUS_PRESETS.map((fs) => {
                const open = expandedId === fs.id;
                return (
                  <div key={fs.id} className="transition">
                    <button
                      type="button"
                      onClick={() => setExpandedId(open ? "" : fs.id)}
                      className="w-full px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left hover:bg-slate-50/70 cursor-pointer"
                    >
                      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                        {open ? (
                          <ChevronDown className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm leading-snug">
                            {fs.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                            {fs.basedOn} • Applied to: <b>{fs.appliedTo}</b>
                          </div>
                        </div>
                      </div>
                      <span className="min-h-7 py-1 px-2.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center sm:whitespace-nowrap max-w-full sm:shrink-0 self-start sm:self-center leading-snug">
                        Top Rate: {fs.topRate}
                      </span>
                    </button>

                    {open && (
                      <div className="px-5 pb-5 pt-1 bg-slate-50/50 border-t border-slate-100 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div className="p-3 rounded-xl bg-white border border-slate-200">
                            <span className="text-slate-400 block">
                              Standard Deduction
                            </span>
                            <span className="font-bold text-slate-900">
                              {fs.stdDeduction}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-white border border-slate-200">
                            <span className="text-slate-400 block">
                              Rebate & Threshold
                            </span>
                            <span className="font-semibold text-emerald-700">
                              {fs.rebateRule}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-white border border-slate-200">
                            <span className="text-slate-400 block">
                              Surcharge / Cess Formula
                            </span>
                            <span className="font-semibold text-slate-800">
                              {fs.cess}
                            </span>
                          </div>
                        </div>

                        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                                <th className="py-2.5 px-4">
                                  Taxable Income Band
                                </th>
                                <th className="py-2.5 px-4 text-right">
                                  Marginal Tax Rate
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {fs.slabs.map((s) => (
                                <tr key={s.band}>
                                  <td className="py-2 px-4 font-medium text-slate-800">
                                    {s.band}
                                  </td>
                                  <td className="py-2 px-4 text-right font-bold text-indigo-700">
                                    {s.rate}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Tax Estimator */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-indigo-600" />
                <h2 className="font-bold text-slate-900 text-base">
                  Quick Annual Income Tax & Monthly TDS Calculator (FY 2025-26)
                </h2>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700">
                Effective Tax Rate: {taxPreview.effectiveTaxRate.toFixed(2)}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Annual Gross CTC / Salary (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={annualGross}
                  onChange={(e) => setAnnualGross(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Tax Regime
                </label>
                <select
                  value={regime}
                  onChange={(e) => setRegime(e.target.value as IndianTaxRegime)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold whitespace-nowrap"
                >
                  <option value="NEW">New Tax Regime (Default 115BAC)</option>
                  <option value="OLD">Old Tax Regime (80C / HRA / 80D)</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  New: ₹75k std ded + 87A rebate & marginal relief. Old: ₹50k
                  std ded + Chapter VI-A.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  80C / HRA / 80D / 24(b) Exemptions (₹ — Old)
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={regime === "NEW"}
                  value={deductions80C}
                  onChange={(e) => setDeductions80C(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 text-sm disabled:opacity-50"
                />
              </div>
            </div>

            {/* Primary Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] uppercase text-slate-500">
                  Net Taxable Income
                </div>
                <div className="text-lg font-bold text-slate-900 mt-0.5">
                  ₹{taxPreview.taxableIncome.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Std Ded: ₹{taxPreview.stdDed.toLocaleString("en-IN")}
                  {regime === "OLD" && taxPreview.extraDed > 0
                    ? ` • Exemp: ₹${taxPreview.extraDed.toLocaleString("en-IN")}`
                    : ""}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] uppercase text-slate-500">
                  Slab Tax (Pre-Rebate)
                </div>
                <div className="text-lg font-bold text-slate-900 mt-0.5">
                  ₹{taxPreview.slabTax.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
                  {taxPreview.rebate87A > 0
                    ? `87A Rebate: -₹${taxPreview.rebate87A.toLocaleString("en-IN")}`
                    : taxPreview.marginalRelief > 0
                      ? `87A Marginal Relief: -₹${taxPreview.marginalRelief.toLocaleString("en-IN")}`
                      : `After Rebate: ₹${taxPreview.taxAfterRebate.toLocaleString("en-IN")}`}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] uppercase text-slate-500">
                  Total Annual Tax (incl. Cess)
                </div>
                <div className="text-lg font-bold text-slate-900 mt-0.5">
                  ₹{taxPreview.totalAnnualTax.toLocaleString("en-IN")}/yr
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {taxPreview.surcharge > 0
                    ? `Surcharge (${taxPreview.surchargeRate}%): ₹${taxPreview.surcharge.toLocaleString("en-IN")} • `
                    : ""}
                  4% Cess: ₹{taxPreview.cess.toLocaleString("en-IN")}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <div className="text-[11px] uppercase text-indigo-800 font-semibold">
                  Estimated Monthly TDS
                </div>
                <div className="text-xl font-bold text-indigo-800 mt-0.5">
                  ₹{taxPreview.monthlyTds.toLocaleString("en-IN")} / mo
                </div>
                <div className="text-[11px] text-indigo-700/80 mt-0.5">
                  Effective Rate: {taxPreview.effectiveTaxRate.toFixed(2)}%
                </div>
              </div>
            </div>

            {/* Relief / Surcharge callout badges when applicable */}
            {(taxPreview.rebate87A > 0 ||
              taxPreview.marginalRelief > 0 ||
              taxPreview.surcharge > 0) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {taxPreview.rebate87A > 0 && (
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                    Section 87A Rebate Applied: -₹
                    {taxPreview.rebate87A.toLocaleString("en-IN")}
                  </span>
                )}
                {taxPreview.marginalRelief > 0 && (
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                    Section 87A Marginal Relief Applied: -₹
                    {taxPreview.marginalRelief.toLocaleString("en-IN")} (pre-cess
                    tax capped to income above ₹12,00,000)
                  </span>
                )}
                {taxPreview.surcharge > 0 && (
                  <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                    Surcharge ({taxPreview.surchargeRate}%): ₹
                    {taxPreview.surcharge.toLocaleString("en-IN")}
                    {taxPreview.surchargeMarginalRelief > 0
                      ? ` (after ₹${taxPreview.surchargeMarginalRelief.toLocaleString("en-IN")} surcharge marginal relief)`
                      : ""}
                  </span>
                )}
              </div>
            )}

            {/* Slab-by-Slab Breakdown */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                  Slab-by-Slab Tax Breakdown
                </span>
                <span className="text-[11px] text-slate-500">
                  {regime === "NEW"
                    ? "Section 115BAC (FY 2025-26)"
                    : "Old Tax Regime"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500 bg-white">
                      <th className="py-2 px-4">Income Slab</th>
                      <th className="py-2 px-4 text-right">Rate</th>
                      <th className="py-2 px-4 text-right">Taxable in Slab</th>
                      <th className="py-2 px-4 text-right">Tax (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {taxPreview.slabBreakdown.map((row) => (
                      <tr
                        key={row.label}
                        className={
                          row.taxableInSlab > 0 ? "" : "text-slate-400"
                        }
                      >
                        <td className="py-2 px-4 font-medium">{row.label}</td>
                        <td className="py-2 px-4 text-right font-semibold">
                          {row.ratePercent}%
                        </td>
                        <td className="py-2 px-4 text-right tabular-nums">
                          ₹{row.taxableInSlab.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2 px-4 text-right font-bold tabular-nums text-slate-900">
                          ₹{row.tax.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50/80 font-semibold text-slate-800">
                      <td className="py-2 px-4" colSpan={3}>
                        Slab Tax Subtotal
                      </td>
                      <td className="py-2 px-4 text-right tabular-nums">
                        ₹{taxPreview.slabTax.toLocaleString("en-IN")}
                      </td>
                    </tr>
                    {taxPreview.rebate87A > 0 && (
                      <tr className="bg-emerald-50/50 text-emerald-800 font-semibold">
                        <td className="py-2 px-4" colSpan={3}>
                          Less: Section 87A Rebate
                        </td>
                        <td className="py-2 px-4 text-right tabular-nums">
                          -₹{taxPreview.rebate87A.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    )}
                    {taxPreview.marginalRelief > 0 && (
                      <tr className="bg-emerald-50/50 text-emerald-800 font-semibold">
                        <td className="py-2 px-4" colSpan={3}>
                          Less: Section 87A Marginal Relief
                        </td>
                        <td className="py-2 px-4 text-right tabular-nums">
                          -₹{taxPreview.marginalRelief.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    )}
                    {taxPreview.surcharge > 0 && (
                      <tr className="bg-amber-50/40 text-amber-900 font-semibold">
                        <td className="py-2 px-4" colSpan={3}>
                          Add: Surcharge ({taxPreview.surchargeRate}%)
                        </td>
                        <td className="py-2 px-4 text-right tabular-nums">
                          +₹{taxPreview.surcharge.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    )}
                    <tr className="bg-white text-slate-700">
                      <td className="py-2 px-4" colSpan={3}>
                        Add: Health & Education Cess (4%)
                      </td>
                      <td className="py-2 px-4 text-right tabular-nums font-semibold">
                        +₹{taxPreview.cess.toLocaleString("en-IN")}
                      </td>
                    </tr>
                    <tr className="bg-indigo-50/70 text-indigo-900 font-bold">
                      <td className="py-2.5 px-4" colSpan={3}>
                        Total Annual Tax Payable
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        ₹{taxPreview.totalAnnualTax.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <HrRecordsManager
            moduleName="TAX"
            category="TAX_SLAB"
            heading="Custom Income Tax Slab Brackets"
            description="Maintain custom statutory income tax slab brackets and overrides"
            addButtonLabel="Add Tax Slab"
            titleLabel="Income Bracket / Slab Title"
            subtitleLabel="Rebate / Exemption Notes"
            showEmployee={false}
            amountLabel="Tax Rate (%)"
            amountSuffix="%"
            showDate={false}
            statusOptions={["NEW_REGIME", "OLD_REGIME", "CLOSED"]}
            defaultStatus="NEW_REGIME"
          />
        </div>
      )}

      {/* 2. TDS */}
      {activeTab === "tds" && (
        <div className="space-y-6">
          {/* FY 2025-26 Statutory TDS Rates Quick Reference */}
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-600" />
                <div>
                  <h2 className="font-bold text-slate-900 text-base">
                    FY 2025-26 Statutory TDS Rates Quick Reference
                  </h2>
                  <p className="text-xs text-slate-500">
                    Finance Act 2025 updated thresholds & withholding rates for
                    HR & Accounts verification
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                Income-tax Act, 1961 (FY 2025-26)
              </span>
            </div>
            <ScrollableTableWrapper>
              <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                    <th className="py-2.5 px-4 whitespace-nowrap">Section</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">
                      Nature of Payment
                    </th>
                    <th className="py-2.5 px-4 whitespace-nowrap">TDS Rate</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">
                      Threshold Limit
                    </th>
                    <th className="py-2.5 px-4">Statutory Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {INDIAN_TDS_SECTIONS_FY2025_26.map((row) => (
                    <tr key={row.section} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
                        Sec {row.section}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {row.natureOfPayment}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-800 whitespace-nowrap">
                        {row.rate}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-emerald-700 whitespace-nowrap">
                        {row.threshold}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollableTableWrapper>
          </div>

          <HrRecordsManager
            moduleName="TAX"
            category="TDS_ENTRY"
            heading="Monthly Employee TDS Deductions (Section 192)"
            description="Track monthly tax deducted at source, PAN verification & quarterly Form 24Q challan deposits"
            addButtonLabel="Record TDS Entry"
            titleLabel="TDS Period / Challan Reference"
            subtitleLabel="Section 192 / Quarter / PAN Remarks"
            amountLabel="TDS Deducted (₹)"
            amountPrefix="₹"
            dateLabel="Deduction Date"
            statusOptions={["DEDUCTED", "PENDING", "COMPLETED"]}
            defaultStatus="DEDUCTED"
          />
        </div>
      )}

      {/* 3. CONFIGURATION */}
      {activeTab === "configuration" && (
        <form
          onSubmit={handleSaveTaxConfig}
          className="bg-white rounded-2xl border border-slate-200/80 p-6 max-w-2xl space-y-5"
        >
          <div className="flex items-center gap-2">
            <Landmark className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                Statutory Tax & TAN Configuration
              </h2>
              <p className="text-xs text-slate-500">
                Company-wide defaults for employee tax declarations and Form 16
                / 24Q filings
              </p>
            </div>
          </div>

          {savedMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          {saveError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {saveError}
            </div>
          )}

          <fieldset
            disabled={isReadOnly || tanLoading}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 disabled:opacity-75"
          >
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Default Employee Tax Regime
              </label>
              <select
                value={defaultRegime}
                onChange={(e) => {
                  const next = e.target.value as "NEW_REGIME" | "OLD_REGIME";
                  setDefaultRegime(next);
                  setStandardDeduction(
                    String(
                      next === "NEW_REGIME"
                        ? STANDARD_DEDUCTION_NEW_REGIME
                        : STANDARD_DEDUCTION_OLD_REGIME
                    )
                  );
                }}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold whitespace-nowrap"
              >
                <option value="NEW_REGIME">New Tax Regime (Default)</option>
                <option value="OLD_REGIME">Old Tax Regime</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Employer TAN Number
              </label>
              <input
                type="text"
                maxLength={10}
                placeholder={tanLoading ? "Loading TAN..." : "e.g. MUMO12345E"}
                value={employerTan}
                onChange={(e) => setEmployerTan(e.target.value.toUpperCase())}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 text-sm font-mono uppercase"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Saved directly to the organization profile (preserves GSTIN &amp;
                CIN) for Form 16 / 24Q filings.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Standard Deduction (₹)
              </label>
              <input
                type="number"
                min="0"
                value={standardDeduction}
                onChange={(e) => setStandardDeduction(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Health & Education Cess (%)
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={cessPercent}
                onChange={(e) => setCessPercent(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 text-sm font-semibold"
              />
            </div>
          </fieldset>

          <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
            <b>Employer TAN</b> is persisted on the organization record in the
            database. <b>Default Regime</b>, <b>Standard Deduction</b>, and{" "}
            <b>Cess %</b> are saved as this organization&apos;s calculator
            defaults (or reset via &ldquo;Load Country Preset Rules&rdquo;).
          </p>

          {!isReadOnly && (
            <button
              type="submit"
              disabled={tanLoading}
              className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>Save Tax Settings</span>
            </button>
          )}
        </form>
      )}
    </div>
  );
}

export default function TaxConfigurationPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading tax configuration...
          </div>
        }
      >
        <TaxConfigurationContent />
      </Suspense>
    </AppShell>
  );
}
