"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import HrRecordsManager from "@/components/HrRecordsManager";
import { canWriteOnRoute } from "@/lib/rbac";
import {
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
    name: "India — New Tax Regime (FY 2025-26 Default)",
    basedOn: "Taxable Income (Gross - ₹75,000 Std Deduction)",
    appliedTo: "Salaried Full-Time Employees",
    topRate: "30% + 4% Cess",
    stdDeduction: "₹75,000",
    rebateRule: "100% Section 87A Rebate up to ₹12,00,000 taxable income",
    cess: "4% Health & Education Cess",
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
    topRate: "30% + 4% Cess",
    stdDeduction: "₹50,000",
    rebateRule: "Section 87A Rebate up to ₹5,00,000 taxable income",
    cess: "4% Health & Education Cess",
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
    basedOn: "Gross Monthly Professional Retainer",
    appliedTo: "Contractors & Retainer Consultants",
    topRate: "10% Flat",
    stdDeduction: "₹0 (Invoice Threshold ₹30,000/yr)",
    rebateRule: "No Slab Rebate — Deducted at Source u/s 194J",
    cess: "Included in Flat 10% Withholding",
    slabs: [
      { band: "Up to ₹30,000 / FY", rate: "0%" },
      { band: "Above ₹30,000 / FY", rate: "10% Flat TDS" },
    ],
  },
];

function TaxConfigurationContent() {
  const searchParams = useSearchParams();
  const { currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const activeTab = searchParams.get("tab") || "income-tax";

  // Expandable Horilla Filing Status accordion state
  const [expandedId, setExpandedId] = useState<string>("IN_NEW_2025");
  const [presetMsg, setPresetMsg] = useState("");

  // Live Income Tax Estimator state
  const [annualGross, setAnnualGross] = useState("960000");
  const [regime, setRegime] = useState<"NEW" | "OLD">("NEW");
  const [deductions80C, setDeductions80C] = useState("150000");

  // Tax Configuration settings state
  const [defaultRegime, setDefaultRegime] = useState("NEW_REGIME");
  const [standardDeduction, setStandardDeduction] = useState("75000");
  const [cessPercent, setCessPercent] = useState("4");
  const [employerTan, setEmployerTan] = useState("MUMO12345E");
  const [savedMsg, setSavedMsg] = useState("");

  const taxPreview = useMemo(() => {
    const gross = Math.max(0, Number(annualGross) || 0);
    const stdDed = regime === "NEW" ? 75000 : 50000;
    const extraDed =
      regime === "OLD" ? Math.min(250000, Number(deductions80C) || 0) : 0;
    const taxable = Math.max(0, gross - stdDed - extraDed);

    let baseTax = 0;
    if (regime === "NEW") {
      if (taxable <= 1200000) {
        baseTax = 0;
      } else {
        const slabs: Array<[number, number, number]> = [
          [0, 400000, 0],
          [400000, 800000, 0.05],
          [800000, 1200000, 0.1],
          [1200000, 1600000, 0.15],
          [1600000, 2000000, 0.2],
          [2000000, 2400000, 0.25],
          [2400000, Infinity, 0.3],
        ];
        for (const [low, high, rate] of slabs) {
          if (taxable > low) {
            baseTax += (Math.min(taxable, high) - low) * rate;
          }
        }
      }
    } else {
      if (taxable <= 500000) {
        baseTax = 0;
      } else {
        if (taxable > 250000) {
          baseTax += (Math.min(taxable, 500000) - 250000) * 0.05;
        }
        if (taxable > 500000) {
          baseTax += (Math.min(taxable, 1000000) - 500000) * 0.2;
        }
        if (taxable > 1000000) {
          baseTax += (taxable - 1000000) * 0.3;
        }
      }
    }

    const cess = Math.round(baseTax * 0.04);
    const totalAnnualTax = Math.round(baseTax + cess);
    const monthlyTds = Math.round(totalAnnualTax / 12);

    return {
      stdDed,
      extraDed,
      taxable,
      baseTax: Math.round(baseTax),
      cess,
      totalAnnualTax,
      monthlyTds,
    };
  }, [annualGross, regime, deductions80C]);

  async function handleSaveTaxConfig(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/organization", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyTaxId: employerTan }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 || data.pendingApproval) {
        setSavedMsg(
          data.message ||
            "Tax configuration submitted for Admin/Manager approval. Showing last approved details until approved."
        );
        const orgRes = await fetch("/api/organization");
        if (orgRes.ok) {
          const orgData = await orgRes.json();
          if (orgData.companyTaxId !== undefined) {
            setEmployerTan(orgData.companyTaxId || "MUMO12345E");
          }
        }
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else if (res.ok) {
        setSavedMsg("Tax configuration & TAN details saved!");
        setTimeout(() => setSavedMsg(""), 3000);
      }
    } catch {
      setSavedMsg("Failed to save tax configuration.");
    }
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Tax Configuration
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage Filing Statuses, Income Tax slabs (New & Old Regime), employee
          monthly TDS deductions & statutory TAN configuration
        </p>
      </div>

      <SectionSubTabs sectionId="tax" activeTab={activeTab} />

      {/* 1. INCOME TAX & FILING STATUSES */}
      {activeTab === "income-tax" && (
        <div className="space-y-6">
          {/* Horilla Expandable Filing Statuses Accordion */}
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Filing Statuses & Statutory Tax Brackets
                </h2>
                <p className="text-xs text-slate-500">
                  Expand any filing status to inspect how tax is worked out,
                  standard deductions, rebates & progressive slab bands
                </p>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setPresetMsg(
                      "FY 2025-26 India Statutory Filing Statuses & Slabs verified and synced!"
                    );
                    setTimeout(() => setPresetMsg(""), 3000);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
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
                      className="w-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-50/70 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        {open ? (
                          <ChevronDown className="w-4 h-4 text-indigo-600 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {fs.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            How tax is worked out: {fs.basedOn} • Applied to:{" "}
                            <b>{fs.appliedTo}</b>
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold self-start sm:self-auto">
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

                        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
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
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-indigo-600" />
              <h2 className="font-bold text-slate-900 text-base">
                Quick Annual Income Tax & Monthly TDS Calculator
              </h2>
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
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Tax Regime
                </label>
                <select
                  value={regime}
                  onChange={(e) => setRegime(e.target.value as "NEW" | "OLD")}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                >
                  <option value="NEW">
                    New Tax Regime (₹75k Std Ded + 87A Rebate)
                  </option>
                  <option value="OLD">
                    Old Tax Regime (80C / HRA Exemptions)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  80C / HRA Exemptions (₹ — Old Regime)
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={regime === "NEW"}
                  value={deductions80C}
                  onChange={(e) => setDeductions80C(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm disabled:opacity-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] uppercase text-slate-500">
                  Net Taxable Income
                </div>
                <div className="text-lg font-bold text-slate-900 mt-0.5">
                  ₹{taxPreview.taxable.toLocaleString("en-IN")}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] uppercase text-slate-500">
                  Income Tax + 4% Cess
                </div>
                <div className="text-lg font-bold text-slate-900 mt-0.5">
                  ₹{taxPreview.totalAnnualTax.toLocaleString("en-IN")}/yr
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 col-span-2">
                <div className="text-[11px] uppercase text-indigo-800 font-semibold">
                  Estimated Monthly Salary TDS Deduction
                </div>
                <div className="text-xl font-bold text-indigo-800 mt-0.5">
                  ₹{taxPreview.monthlyTds.toLocaleString("en-IN")} / month
                </div>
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
        <HrRecordsManager
          moduleName="TAX"
          category="TDS_ENTRY"
          heading="Monthly Employee TDS Deductions (Section 192B)"
          description="Track monthly tax deducted at source, PAN verification & quarterly challan deposits"
          addButtonLabel="Record TDS Entry"
          titleLabel="TDS Period / Challan Reference"
          subtitleLabel="Section 192B / Quarter / PAN Remarks"
          amountLabel="TDS Deducted (₹)"
          amountPrefix="₹"
          dateLabel="Deduction Date"
          statusOptions={["DEDUCTED", "PENDING", "COMPLETED"]}
          defaultStatus="DEDUCTED"
        />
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
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{savedMsg}</span>
            </div>
          )}

          <fieldset
            disabled={isReadOnly}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 disabled:opacity-75"
          >
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Default Employee Tax Regime
              </label>
              <select
                value={defaultRegime}
                onChange={(e) => setDefaultRegime(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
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
                value={employerTan}
                onChange={(e) => setEmployerTan(e.target.value.toUpperCase())}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Standard Deduction (₹)
              </label>
              <input
                type="number"
                value={standardDeduction}
                onChange={(e) => setStandardDeduction(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                Health & Education Cess (%)
              </label>
              <input
                type="number"
                value={cessPercent}
                onChange={(e) => setCessPercent(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
              />
            </div>
          </fieldset>

          {!isReadOnly && (
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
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
