"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import SectionSubTabs, {
  useResolvedSubTab,
} from "@/components/SectionSubTabs";
import HrRecordsManager, {
  type HrRecordItem,
} from "@/components/HrRecordsManager";
import {
  Boxes,
  CheckCircle2,
  Clock,
  IndianRupee,
  Laptop,
  Wrench,
} from "lucide-react";

function inferAssetCategory(title: string, subtitle: string | null): string {
  const s = `${title} ${subtitle || ""}`.toLowerCase();
  if (s.includes("macbook") || s.includes("laptop") || s.includes("thinkpad") || s.includes("dell")) {
    return "Laptops & Workstations";
  }
  if (s.includes("monitor") || s.includes("display") || s.includes("screen")) {
    return "Monitors & Displays";
  }
  if (s.includes("iphone") || s.includes("ipad") || s.includes("phone") || s.includes("tablet")) {
    return "Mobiles & Tablets";
  }
  return "Accessories, Peripherals & Office";
}

function AssetsContent() {
  const activeTab = useResolvedSubTab("assets", "dashboard");

  const [records, setRecords] = useState<HrRecordItem[]>([]);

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
      const cat = inferAssetCategory(a.title, a.subtitle);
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

          <HrRecordsManager
            moduleName="ASSETS"
            category="ASSET"
            heading="Company Asset Register"
            description="Track individual hardware units, serial numbers, asset tags & assigned employees"
            addButtonLabel="Register New Asset"
            titleLabel="Asset Model & Serial No"
            subtitleLabel="Asset Tag, Category, Batch & Condition"
            amountLabel="Purchase Value (₹)"
            amountPrefix="₹"
            dateLabel="Purchase / Issue Date"
            statusOptions={["AVAILABLE", "ALLOCATED", "IN_PROGRESS", "CLOSED"]}
            defaultStatus="AVAILABLE"
            onChanged={loadAssets}
          />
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
