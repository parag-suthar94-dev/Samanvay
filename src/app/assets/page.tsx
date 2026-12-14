"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs, {
  useResolvedSubTab,
} from "@/components/SectionSubTabs";
import HrRecordsManager, {
  type HrRecordItem,
} from "@/components/HrRecordsManager";
import AssetRegisterPanel from "@/components/AssetRegisterPanel";
import {
  ASSET_CONDITIONS,
  computeAssetHistoryStats,
  getAssetConditionMeta,
  inferAssetCategory,
  parseAssetMeta,
  type AssetCondition,
  type AssetHistoryEntry,
  type AssetHistoryEventType,
} from "@/lib/asset-register";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  IndianRupee,
  Laptop,
  Receipt,
  ShieldCheck,
  UserCheck,
  Wrench,
} from "lucide-react";

type LedgerFilter = "ALL" | "PURCHASED" | "ASSIGNED" | "RETURNED" | "REPAIR";

interface LedgerRow {
  key: string;
  assetId: string;
  assetTitle: string;
  assetTag: string;
  serialNumber: string;
  entry: AssetHistoryEntry;
}

interface LedgerBillPreview {
  assetTitle: string;
  docLabel: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  billNumber?: string;
  vendorName?: string;
}

const LEDGER_EVENT_BADGE: Record<
  AssetHistoryEventType,
  { label: string; badgeClass: string }
> = {
  PURCHASED: {
    label: "Purchased",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  ASSIGNED: {
    label: "Assigned",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  RETURNED: {
    label: "Returned",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  REPAIR: {
    label: "Repair",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  CONDITION_CHANGE: {
    label: "Condition",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
};

const LEDGER_FILTERS: { id: LedgerFilter; label: string }[] = [
  { id: "ALL", label: "All Events" },
  { id: "PURCHASED", label: "Purchased" },
  { id: "ASSIGNED", label: "Assigned" },
  { id: "RETURNED", label: "Returned" },
  { id: "REPAIR", label: "Repairs" },
];

function isImageData(mimeType: string, dataUrl: string): boolean {
  return (
    mimeType.toLowerCase().startsWith("image/") ||
    dataUrl.toLowerCase().startsWith("data:image/")
  );
}

function isPdfData(mimeType: string, dataUrl: string): boolean {
  return (
    mimeType.toLowerCase().includes("pdf") ||
    dataUrl.toLowerCase().startsWith("data:application/pdf")
  );
}

function AssetsContent() {
  const activeTab = useResolvedSubTab("assets", "dashboard");
  const { formatDate } = useWorkspaceSession();

  const [records, setRecords] = useState<HrRecordItem[]>([]);
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>("ALL");
  const [ledgerBillPreview, setLedgerBillPreview] =
    useState<LedgerBillPreview | null>(null);

  const loadAssets = useCallback(async () => {
    const res = await fetch("/api/hr-records?module=ASSETS");
    if (res.ok) {
      const d = await res.json();
      setRecords(d.records || []);
    }
  }, []);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  const assets = useMemo(
    () => records.filter((r) => r.category === "ASSET"),
    [records]
  );
  const batches = useMemo(
    () => records.filter((r) => r.category === "ASSET_BATCH"),
    [records]
  );
  const allocations = useMemo(
    () => records.filter((r) => r.category === "ASSET_ALLOCATION"),
    [records]
  );
  const serviceReports = useMemo(
    () => records.filter((r) => r.category === "ASSET_SERVICE"),
    [records]
  );

  const allocatedCount = assets.filter((a) => a.status === "ALLOCATED").length;
  const availableCount = assets.filter((a) => a.status === "AVAILABLE").length;
  const pendingRequests = allocations.filter(
    (a) => a.status === "PENDING"
  ).length;
  const totalAssetValue = assets.reduce((sum, a) => sum + (a.amount || 0), 0);

  const categorySummary = useMemo(() => {
    const map = new Map<
      string,
      { total: number; allocated: number; available: number; value: number }
    >();
    for (const a of assets) {
      const meta = parseAssetMeta(a);
      const cat = inferAssetCategory(a.title, a.subtitle, meta.assetCategory);
      const cur = map.get(cat) || {
        total: 0,
        allocated: 0,
        available: 0,
        value: 0,
      };
      cur.total += 1;
      if (a.status === "ALLOCATED") cur.allocated += 1;
      if (a.status === "AVAILABLE") cur.available += 1;
      cur.value += a.amount || 0;
      map.set(cat, cur);
    }
    return Array.from(map.entries());
  }, [assets]);

  const conditionCounts = useMemo(() => {
    const counts: Record<AssetCondition, number> = {
      NEW: 0,
      WORKING: 0,
      USED: 0,
      NEEDS_REPAIR: 0,
      NOT_WORKING: 0,
      RETIRED: 0,
    };
    for (const a of assets) {
      const meta = parseAssetMeta(a);
      counts[meta.condition] = (counts[meta.condition] || 0) + 1;
    }
    return counts;
  }, [assets]);

  const attentionCount =
    conditionCounts.NEEDS_REPAIR + conditionCounts.NOT_WORKING;

  const { ledgerRows, ledgerSummary } = useMemo(() => {
    const rows: LedgerRow[] = [];
    let totalAssignments = 0;
    let totalRepairs = 0;
    let totalRepairSpend = 0;
    let assetsWithBills = 0;

    for (const asset of assets) {
      const meta = parseAssetMeta(asset);
      const stats = computeAssetHistoryStats(meta);
      totalAssignments += stats.assignedCount;
      totalRepairs += stats.repairCount;
      totalRepairSpend += stats.totalRepairCost;

      const hasAnyDoc =
        Boolean(meta.billFileDataUrl) ||
        meta.history.some((entry) => Boolean(entry.billFileDataUrl));
      if (hasAnyDoc) assetsWithBills += 1;

      for (const entry of meta.history) {
        rows.push({
          key: `${asset.id}-${entry.id}`,
          assetId: asset.id,
          assetTitle: asset.title,
          assetTag: meta.assetTag,
          serialNumber: meta.serialNumber,
          entry,
        });
      }
    }

    rows.sort((a, b) => {
      const dateCmp = (b.entry.date || "").localeCompare(a.entry.date || "");
      if (dateCmp !== 0) return dateCmp;
      return (b.entry.createdAt || "").localeCompare(a.entry.createdAt || "");
    });

    return {
      ledgerRows: rows,
      ledgerSummary: {
        totalAssignments,
        totalRepairs,
        totalRepairSpend,
        assetsWithBills,
      },
    };
  }, [assets]);

  const filteredLedgerRows = useMemo(() => {
    if (ledgerFilter === "ALL") return ledgerRows;
    return ledgerRows.filter((row) => row.entry.type === ledgerFilter);
  }, [ledgerRows, ledgerFilter]);

  function downloadLedgerDoc(dataUrl: string, fileName: string) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName || "asset-document";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Assets
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Category-grouped hardware register, vendor batches, employee asset
          requests & return handovers, service/damage logs & audit history
        </p>
      </div>

      <SectionSubTabs sectionId="assets" activeTab={activeTab} />

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Registered Assets</span>
                <Laptop className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {assets.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Across {batches.length} batch{batches.length === 1 ? "" : "es"}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>In-Use vs Free</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {allocatedCount}{" "}
                <span className="text-sm font-normal text-teal-700">
                  ({availableCount} free)
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Pending Requests</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-2">
                {pendingRequests}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Service / Damage</span>
                <Wrench className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-bold text-rose-700 mt-2">
                {serviceReports.length}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Asset Book Value</span>
                <IndianRupee className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                ₹{totalAssetValue.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          {/* Asset Condition Health */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Asset Condition Health
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {attentionCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
                    <AlertTriangle className="w-3 h-3" />
                    <span>
                      {attentionCount} needing repair / replacement
                    </span>
                  </span>
                )}
                <Link
                  href="/assets?tab=assets"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
                >
                  Open Register →
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ASSET_CONDITIONS.map((cond) => {
                const count = conditionCounts[cond.value] || 0;
                return (
                  <div
                    key={cond.value}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap ${cond.badgeClass}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${cond.dotClass}`}
                    />
                    <span>{cond.label}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-white/80 text-slate-900 font-bold text-[11px]">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <Link
              href="/assets?tab=assets"
              className="p-5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition"
            >
              <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                <Laptop className="w-4 h-4 text-indigo-600" />
                <span>Asset Categories & Register →</span>
              </div>
              <p className="text-slate-500 mt-1">
                Category summary cards, serial numbers, tags & assigned
                custodians
              </p>
            </Link>

            <Link
              href="/assets?tab=batches"
              className="p-5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition"
            >
              <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                <Boxes className="w-4 h-4 text-violet-600" />
                <span>Asset Batches →</span>
              </div>
              <p className="text-slate-500 mt-1">
                Vendor purchase batches, warranties & unit counts
              </p>
            </Link>

            <Link
              href="/assets?tab=requests-allocation"
              className="p-5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition"
            >
              <div className="font-bold text-slate-900 text-sm">
                Requests, Returns & Service Logs →
              </div>
              <p className="text-slate-500 mt-1">
                Approve allocations, mark returned hardware & log repairs
              </p>
            </Link>
          </div>
        </div>
      )}

      {/* 2. ASSETS (HORILLA CATEGORY CARDS + REGISTER) */}
      {activeTab === "assets" && (
        <div className="space-y-5">
          {categorySummary.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {categorySummary.map(([cat, stats]) => (
                <div
                  key={cat}
                  className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-2"
                >
                  <div className="text-xs font-bold text-slate-800">{cat}</div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {stats.total}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      ₹{stats.value.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-semibold pt-1 border-t border-slate-100">
                    <span className="text-indigo-700">
                      {stats.allocated} Allocated
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="text-teal-700">
                      {stats.available} Available
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <AssetRegisterPanel onChanged={loadAssets} />
        </div>
      )}

      {/* 3. ASSET BATCHES */}
      {activeTab === "batches" && (
        <HrRecordsManager
          moduleName="ASSETS"
          category="ASSET_BATCH"
          heading="Asset Procurement Batches"
          description="Group purchased laptops, monitors, chairs & devices by vendor invoice batch"
          addButtonLabel="Add Asset Batch"
          titleLabel="Batch Code & Hardware Description"
          subtitleLabel="Vendor Name, Invoice & Warranty Details"
          showEmployee={false}
          amountLabel="Units in Batch"
          dateLabel="Procurement Date"
          statusOptions={["ACTIVE", "CLOSED"]}
          defaultStatus="ACTIVE"
          onChanged={loadAssets}
        />
      )}

      {/* 4. REQUESTS, ALLOCATIONS, RETURNS & SERVICE REPORTS */}
      {activeTab === "requests-allocation" && (
        <HrRecordsManager
          moduleName="ASSETS"
          category="ASSET_ALLOCATION"
          enableReturnAction
          subTabs={[
            {
              category: "ASSET_ALLOCATION",
              label: "Asset Requests & Allocations",
              heading: "Asset Requests, Allocations & Returns",
              description:
                "Approve employee asset requests or click Return when hardware is handed back (auto-logged to Asset History)",
              addButtonLabel: "New Allocation / Request",
              titleLabel: "Requested Asset / Tag",
              subtitleLabel: "Justification / Handover Condition",
              dateLabel: "Request / Issue Date",
              statusOptions: [
                "PENDING",
                "APPROVED",
                "ALLOCATED",
                "RETURNED",
                "REJECTED",
              ],
              defaultStatus: "PENDING",
              enableApproveReject: true,
            },
            {
              category: "ASSET_SERVICE",
              label: "Service & Damage Reports",
              heading: "Asset Repair, Service & Damage Reports",
              description:
                "Track warranty claims, accidental damage incidents & IT repair costs",
              addButtonLabel: "Log Service / Damage Report",
              titleLabel: "Asset Tag & Issue Summary",
              subtitleLabel: "Vendor Service Center & Resolution Notes",
              amountLabel: "Repair / Recovery Cost (₹)",
              amountPrefix: "₹",
              dateLabel: "Reported Date",
              statusOptions: ["IN_PROGRESS", "COMPLETED", "PENDING", "CLOSED"],
              defaultStatus: "IN_PROGRESS",
              enableApproveReject: false,
            },
          ]}
          heading="Asset Requests & Employee Allocations"
          description="Approve employee asset requests or mark returned hardware (automatically recorded in Asset History)"
          addButtonLabel="New Allocation / Request"
          titleLabel="Requested Asset / Tag"
          subtitleLabel="Justification / Handover Remarks"
          dateLabel="Request / Issue Date"
          statusOptions={[
            "PENDING",
            "APPROVED",
            "ALLOCATED",
            "RETURNED",
            "REJECTED",
          ]}
          defaultStatus="PENDING"
          enableApproveReject
          onChanged={loadAssets}
        />
      )}

      {/* 5. ASSET HISTORY */}
      {activeTab === "history" && (
        <div className="space-y-6">
          {/* Global Asset Lifecycle & Repair Ledger */}
          <div className="space-y-4">
            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Total Assignments</span>
                  <UserCheck className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">
                  {ledgerSummary.totalAssignments}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Total Repairs</span>
                  <Wrench className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">
                  {ledgerSummary.totalRepairs}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Total Repair Spend (₹)</span>
                  <IndianRupee className="w-4 h-4 text-violet-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">
                  ₹{ledgerSummary.totalRepairSpend.toLocaleString("en-IN")}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Assets with Bills / Vouchers</span>
                  <Receipt className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-2">
                  {ledgerSummary.assetsWithBills}
                </div>
              </div>
            </div>

            {/* Ledger Table Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
                    <History className="w-4 h-4 text-indigo-600" />
                    <span>Asset Lifecycle &amp; Repair Ledger</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Aggregated timeline of purchases, employee assignments,
                    returns, condition changes &amp; repair vouchers across all
                    registered assets
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {LEDGER_FILTERS.map((f) => {
                    const active = ledgerFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        data-ro-keep="true"
                        onClick={() => setLedgerFilter(f.id)}
                        className={`h-8 px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                          active
                            ? "bg-indigo-600 text-white shadow-2xs"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-5 min-w-[200px]">
                        Asset Model / Tag
                      </th>
                      <th className="py-3 px-4 whitespace-nowrap">Event</th>
                      <th className="py-3 px-4 whitespace-nowrap">Date</th>
                      <th className="py-3 px-4 min-w-[150px]">
                        Employee / Vendor
                      </th>
                      <th className="py-3 px-4 whitespace-nowrap">Cost (₹)</th>
                      <th className="py-3 px-4 min-w-[200px]">Notes</th>
                      <th className="py-3 px-5 text-right whitespace-nowrap">
                        Bill / Voucher
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLedgerRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-xs text-slate-400"
                        >
                          No asset lifecycle events found for this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredLedgerRows.map((row) => {
                        const { entry } = row;
                        const evBadge =
                          LEDGER_EVENT_BADGE[entry.type] ||
                          LEDGER_EVENT_BADGE.CONDITION_CHANGE;
                        const actor =
                          entry.employeeName || entry.vendorName || "—";
                        const condInfo =
                          entry.conditionFrom && entry.conditionTo
                            ? `${getAssetConditionMeta(entry.conditionFrom).label} → ${getAssetConditionMeta(entry.conditionTo).label}`
                            : "";

                        return (
                          <tr
                            key={row.key}
                            className="hover:bg-slate-50/70 transition align-top"
                          >
                            <td className="py-3 px-5">
                              <div className="font-semibold text-slate-900 text-xs">
                                {row.assetTitle}
                              </div>
                              {(row.assetTag || row.serialNumber) && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  {row.assetTag && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-semibold text-slate-700">
                                      {row.assetTag}
                                    </span>
                                  )}
                                  {row.serialNumber && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200/70 text-[10px] font-mono text-slate-500">
                                      S/N: {row.serialNumber}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${evBadge.badgeClass}`}
                              >
                                {evBadge.label}
                              </span>
                            </td>

                            <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                              {entry.date ? formatDate(entry.date) : "—"}
                            </td>

                            <td className="py-3 px-4 text-xs text-slate-700">
                              <div className="font-medium text-slate-800">
                                {actor}
                              </div>
                              {entry.billNumber && (
                                <div className="text-[11px] font-mono text-slate-400">
                                  Bill #{entry.billNumber}
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4 text-xs font-bold text-slate-900 whitespace-nowrap">
                              {entry.cost !== null &&
                              entry.cost !== undefined &&
                              Number(entry.cost) > 0
                                ? `₹${Number(entry.cost).toLocaleString("en-IN")}`
                                : "—"}
                            </td>

                            <td className="py-3 px-4 text-xs text-slate-600">
                              <div className="font-semibold text-slate-800">
                                {entry.title}
                              </div>
                              {condInfo && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {condInfo}
                                </div>
                              )}
                              {entry.notes && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {entry.notes}
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-5 text-right whitespace-nowrap">
                              {entry.billFileDataUrl ? (
                                <button
                                  type="button"
                                  data-ro-keep="true"
                                  onClick={() =>
                                    setLedgerBillPreview({
                                      assetTitle: row.assetTitle,
                                      docLabel:
                                        entry.type === "REPAIR"
                                          ? "Repair Bill / Voucher"
                                          : "Purchase Bill",
                                      fileName:
                                        entry.billFileName ||
                                        (entry.type === "REPAIR"
                                          ? "repair-voucher"
                                          : "purchase-bill"),
                                      mimeType: entry.billMimeType || "",
                                      dataUrl: entry.billFileDataUrl || "",
                                      billNumber: entry.billNumber,
                                      vendorName: entry.vendorName,
                                    })
                                  }
                                  className="h-7 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>View Bill / Voucher</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  —
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <HrRecordsManager
            moduleName="ASSETS"
            category="ASSET_HISTORY"
            heading="Asset Assignment & Return Audit History"
            description="Chronological log of all asset issuances, transfers, repairs & returns"
            addButtonLabel="Log History Event"
            titleLabel="Event / Asset Tag"
            subtitleLabel="Condition & Handover Notes"
            dateLabel="Event Date"
            statusOptions={["ASSIGNED", "RETURNED", "COMPLETED"]}
            defaultStatus="ASSIGNED"
            onChanged={loadAssets}
          />
        </div>
      )}

      {/* Ledger Bill / Voucher Preview Modal */}
      {ledgerBillPreview && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  {isImageData(
                    ledgerBillPreview.mimeType,
                    ledgerBillPreview.dataUrl
                  ) ? (
                    <ImageIcon className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 truncate">
                    {ledgerBillPreview.assetTitle} —{" "}
                    {ledgerBillPreview.docLabel}
                  </h4>
                  <p className="text-[11px] text-slate-500 truncate">
                    {[
                      ledgerBillPreview.fileName,
                      ledgerBillPreview.vendorName
                        ? `Vendor: ${ledgerBillPreview.vendorName}`
                        : "",
                      ledgerBillPreview.billNumber
                        ? `Bill #${ledgerBillPreview.billNumber}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    downloadLedgerDoc(
                      ledgerBillPreview.dataUrl,
                      ledgerBillPreview.fileName
                    )
                  }
                  className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setLedgerBillPreview(null)}
                  className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-100/70 flex-1 overflow-auto flex items-center justify-center min-h-[400px]">
              {isImageData(
                ledgerBillPreview.mimeType,
                ledgerBillPreview.dataUrl
              ) ? (
                <img
                  src={ledgerBillPreview.dataUrl}
                  alt={ledgerBillPreview.fileName}
                  className="max-w-full max-h-[70vh] rounded-xl border border-slate-200 bg-white shadow-xs object-contain"
                />
              ) : isPdfData(
                ledgerBillPreview.mimeType,
                ledgerBillPreview.dataUrl
              ) ? (
                <iframe
                  src={ledgerBillPreview.dataUrl}
                  title={ledgerBillPreview.fileName}
                  className="w-full h-[70vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <div className="text-center space-y-3 py-10">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600">
                    Inline preview is not available for this file type.
                  </p>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      downloadLedgerDoc(
                        ledgerBillPreview.dataUrl,
                        ledgerBillPreview.fileName
                      )
                    }
                    className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AssetsPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading assets workspace...
          </div>
        }
      >
        <AssetsContent />
      </Suspense>
    </AppShell>
  );
}
