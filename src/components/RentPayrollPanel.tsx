"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  IndianRupee,
  RefreshCw,
  Save,
  Search,
  X,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  computeRentTdsAmount,
  round2,
  type RentPayrollRowItem,
  type RentPayrollSummary,
} from "@/lib/rent-payroll";
import { todayISO } from "@/lib/utils";

function formatCurrency(val: number): string {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export default function RentPayrollPanel({
  month,
  onMonthChange,
}: {
  month: string;
  onMonthChange?: (nextMonth: string) => void;
}) {
  const { currentRouteAccess, activeOrganizationId, formatDate } =
    useWorkspaceSession();
  const canWrite = canWriteOnRoute(currentRouteAccess);

  const [summary, setSummary] = useState<RentPayrollSummary | null>(null);
  const [rows, setRows] = useState<RentPayrollRowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "PAID">("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPaidDate, setBulkPaidDate] = useState(todayISO());
  const [perRowDates, setPerRowDates] = useState<Record<string, string>>({});
  const [unlockAllPaid, setUnlockAllPaid] = useState(false);
  const [editingIds, setEditingIds] = useState<string[]>([]);
  const [rowEdits, setRowEdits] = useState<
    Record<
      string,
      {
        grossRent: string;
        tdsMode: "PERCENTAGE" | "AMOUNT";
        tdsValue: string;
        status: "PAID" | "PENDING";
        paidDate: string;
      }
    >
  >({});

  useEffect(() => {
    setUnlockAllPaid(false);
    setEditingIds([]);
  }, [month]);

  const loadRentPayroll = useCallback(async () => {
    setLoading(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams({ month });
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const res = await fetch(`/api/payroll/rent?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Failed to load rent payroll records.",
        });
        setRows([]);
        setSummary(null);
        return;
      }
      setSummary(data.summary || null);
      const fetched: RentPayrollRowItem[] = data.rows || [];
      setRows(fetched);
      const nextEdits: Record<
        string,
        {
          grossRent: string;
          tdsMode: "PERCENTAGE" | "AMOUNT";
          tdsValue: string;
          status: "PAID" | "PENDING";
          paidDate: string;
        }
      > = {};
      for (const r of fetched) {
        nextEdits[r.propertyId] = {
          grossRent: String(r.grossRent),
          tdsMode: r.tdsMode === "AMOUNT" ? "AMOUNT" : "PERCENTAGE",
          tdsValue: String(r.tdsValue),
          status: r.status === "PAID" ? "PAID" : "PENDING",
          paidDate: r.paidDate || todayISO(),
        };
      }
      setRowEdits(nextEdits);
      setPerRowDates((prev) => {
        const next: Record<string, string> = { ...prev };
        for (const r of fetched) {
          next[r.propertyId] = r.paidDate || next[r.propertyId] || todayISO();
        }
        return next;
      });
      setSelectedIds([]);
    } catch {
      setBanner({
        type: "err",
        text: "Network error while loading Rent Payroll.",
      });
    } finally {
      setLoading(false);
    }
  }, [month, activeOrganizationId]);

  useEffect(() => {
    void loadRentPayroll();
  }, [loadRentPayroll]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.propertyTitle.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.addressSummary.toLowerCase().includes(q) ||
        r.itemType.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const updateStatus = async (
    propertyIds: string[],
    nextStatus: "PAID" | "PENDING"
  ) => {
    if (!propertyIds.length) return;
    setSaving(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams();
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const paidDatesByProperty: Record<string, string> = {};
      for (const id of propertyIds) {
        paidDatesByProperty[id] = perRowDates[id] || bulkPaidDate || todayISO();
      }
      const res = await fetch(`/api/payroll/rent?${qs.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          propertyIds,
          status: nextStatus,
          paidDate: bulkPaidDate || todayISO(),
          paidDatesByProperty,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Failed to update rent payment status.",
        });
        return;
      }
      setSummary(data.summary || null);
      setRows(data.rows || []);
      setSelectedIds([]);
      setBanner({
        type: "ok",
        text:
          nextStatus === "PAID"
            ? `Marked ${propertyIds.length} rent item(s) as PAID for ${month}.`
            : `Reverted ${propertyIds.length} rent item(s) to PENDING for ${month}.`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Failed to update rent payroll status.",
      });
    } finally {
      setSaving(false);
    }
  };

  const saveEditedRow = async (row: RentPayrollRowItem) => {
    const ed = rowEdits[row.propertyId];
    if (!ed) return;
    setSaving(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams();
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const res = await fetch(`/api/payroll/rent?${qs.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          propertyIds: [row.propertyId],
          status: ed.status,
          paidDate: ed.paidDate || todayISO(),
          overridesByProperty: {
            [row.propertyId]: {
              grossRent: Number(ed.grossRent || 0),
              tdsMode: ed.tdsMode,
              tdsValue: Number(ed.tdsValue || 0),
              status: ed.status,
              paidDate: ed.status === "PAID" ? ed.paidDate || todayISO() : "",
            },
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Failed to save rent payroll changes.",
        });
        return;
      }
      setEditingIds((prev) => prev.filter((id) => id !== row.propertyId));
      await loadRentPayroll();
      setBanner({
        type: "ok",
        text: `Updated "${row.propertyTitle}" (${ed.status}${
          ed.status === "PAID" ? ` · Paid Date: ${ed.paidDate || todayISO()}` : ""
        }).`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Failed to save rent payroll edit.",
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelEditRow = (row: RentPayrollRowItem) => {
    setRowEdits((prev) => ({
      ...prev,
      [row.propertyId]: {
        grossRent: String(row.grossRent),
        tdsMode: row.tdsMode === "AMOUNT" ? "AMOUNT" : "PERCENTAGE",
        tdsValue: String(row.tdsValue),
        status: row.status === "PAID" ? "PAID" : "PENDING",
        paidDate: row.paidDate || todayISO(),
      },
    }));
    setEditingIds((prev) => prev.filter((id) => id !== row.propertyId));
  };

  const isAllRentPaid =
    rows.length > 0 && rows.every((r) => r.status === "PAID");
  const pendingRows = useMemo(
    () => rows.filter((r) => r.status === "PENDING"),
    [rows]
  );
  const selectableFilteredRows = useMemo(
    () => filteredRows.filter((r) => r.status !== "PAID"),
    [filteredRows]
  );
  const isMarkSelectedDisabled =
    saving || selectedIds.length === 0 || isAllRentPaid;
  const isMarkAllDisabled = saving || pendingRows.length === 0;

  const toggleSelect = (propertyId: string) => {
    const target = rows.find((r) => r.propertyId === propertyId);
    if (target?.status === "PAID") return;
    setSelectedIds((prev) =>
      prev.includes(propertyId)
        ? prev.filter((id) => id !== propertyId)
        : [...prev, propertyId]
    );
  };

  const allFilteredSelected =
    selectableFilteredRows.length > 0 &&
    selectableFilteredRows.every((r) => selectedIds.includes(r.propertyId));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableFilteredRows.map((r) => r.propertyId));
    }
  };

  return (
    <div className="space-y-5">
      {/* Scope Notice + Controls */}
      <div className="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold text-slate-900">
                Payroll — Rent Only ({month})
              </h2>
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
                Synced from Invoices → Rent (Rent Only)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Gross Rent, Rent TDS (% or fixed ₹), and Net Rent Payable are tracked here separately and do not modify employee salaries or employee salary slips.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/invoices?tab=rent"
              data-ro-keep="true"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Manage Properties & Bills
            </Link>
            <button
              type="button"
              onClick={() => void loadRentPayroll()}
              data-ro-keep="true"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            {onMonthChange && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-slate-600">Month:</span>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => onMonthChange(e.target.value)}
                  data-ro-keep="true"
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>
            )}
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search property, owner, city..."
                data-ro-keep="true"
                className="rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs text-slate-800 w-56"
              />
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(["ALL", "PENDING", "PAID"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  data-ro-keep="true"
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    statusFilter === st
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {st === "ALL" ? "All" : st === "PENDING" ? "Pending" : "Paid"}
                </button>
              ))}
            </div>
          </div>

          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-500">Payment Date:</span>
                <input
                  type="date"
                  value={bulkPaidDate}
                  onChange={(e) => setBulkPaidDate(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-800"
                />
              </div>
              <button
                type="button"
                disabled={isMarkSelectedDisabled}
                onClick={() => void updateStatus(selectedIds, "PAID")}
                className={
                  isMarkSelectedDisabled
                    ? "inline-flex items-center gap-1.5 rounded-lg bg-slate-200 border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-500 grayscale cursor-not-allowed select-none"
                    : "inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                }
              >
                <CheckCircle2
                  className={`h-3.5 w-3.5 ${
                    isMarkSelectedDisabled ? "text-slate-500" : ""
                  }`}
                />
                Mark Selected Paid ({selectedIds.length})
              </button>
              <button
                type="button"
                disabled={isMarkAllDisabled}
                onClick={() =>
                  void updateStatus(
                    pendingRows.map((r) => r.propertyId),
                    "PAID"
                  )
                }
                className={
                  isMarkAllDisabled
                    ? "inline-flex items-center gap-1.5 rounded-lg bg-slate-200 border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-500 grayscale cursor-not-allowed select-none"
                    : "inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
                }
              >
                {isAllRentPaid ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-slate-500" />
                    Marked Paid
                  </>
                ) : (
                  "Mark All Pending Paid"
                )}
              </button>
            </div>
          )}
        </div>

        {banner && (
          <div
            className={`rounded-lg px-3 py-2 text-xs font-medium border ${
              banner.type === "ok"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}
          >
            {banner.text}
          </div>
        )}
      </div>

      {/* Paid Status Banner */}
      {isAllRentPaid && (
        <div className="rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <CheckCircle2 className="h-4 w-4 text-slate-600" />
            <span>
              All Rent Payroll Marked PAID for {month}.
            </span>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={() => setUnlockAllPaid((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              {unlockAllPaid ? "Done Editing Paid Rent" : "Edit Paid Rent"}
            </button>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Rented Units</span>
            <Building2 className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">
            {summary?.activeCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary?.paidCount ?? 0} Paid · {summary?.pendingCount ?? 0} Pending
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Gross Rent</span>
            <IndianRupee className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900">
            {formatCurrency(summary?.totalGrossRent ?? 0)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Monthly rent across active leases
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Rent TDS</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700">
            {formatCurrency(summary?.totalTdsAmount ?? 0)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Deducted as % or fixed INR
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-emerald-700">
            <span>Net Rent Payable</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-800">
            {formatCurrency(summary?.totalNetRentPayable ?? 0)}
          </div>
          <div className="mt-1 text-xs text-emerald-700">
            Org Maintenance: {formatCurrency(summary?.totalMaintenanceAmount ?? 0)}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                {canWrite && (
                  <th className="px-3 py-3 w-8">
                    <input
                      type="checkbox"
                      disabled={selectableFilteredRows.length === 0}
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed"
                    />
                  </th>
                )}
                <th className="px-3 py-3">Property / Item</th>
                <th className="px-3 py-3">Owner & Tenure</th>
                <th className="px-3 py-3 text-right">Gross Rent</th>
                <th className="px-3 py-3 text-right">Rent TDS</th>
                <th className="px-3 py-3 text-right">Net Rent Payable</th>
                <th className="px-3 py-3">Charges Paid By</th>
                <th className="px-3 py-3">Status & Paid Date</th>
                {canWrite && <th className="px-3 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={canWrite ? 9 : 7}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Loading Rent Payroll for {month}...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canWrite ? 9 : 7}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No rented properties or items active in {month}. Add one under{" "}
                    <Link
                      href="/invoices?tab=rent"
                      className="text-indigo-600 underline font-medium"
                    >
                      Invoices → Rent
                    </Link>
                    .
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isPaid = row.status === "PAID";
                  const isEditing =
                    canWrite &&
                    (unlockAllPaid || editingIds.includes(row.propertyId));
                  const ed = rowEdits[row.propertyId] || {
                    grossRent: String(row.grossRent),
                    tdsMode: row.tdsMode === "AMOUNT" ? "AMOUNT" : "PERCENTAGE",
                    tdsValue: String(row.tdsValue),
                    status: isPaid ? "PAID" : "PENDING",
                    paidDate: row.paidDate || todayISO(),
                  };
                  const liveEditTds = computeRentTdsAmount(
                    Number(ed.grossRent || 0),
                    ed.tdsMode,
                    Number(ed.tdsValue || 0)
                  );
                  const liveEditNet = Math.max(
                    0,
                    round2(Number(ed.grossRent || 0) - liveEditTds)
                  );
                  const tdsLabel =
                    row.tdsMode === "PERCENTAGE"
                      ? `${row.tdsValue}%`
                      : `Fixed`;
                  return (
                    <tr
                      key={row.propertyId}
                      className={
                        isEditing
                          ? "bg-amber-50/40"
                          : "hover:bg-slate-50/70"
                      }
                    >
                      {canWrite && (
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            disabled={isPaid}
                            checked={!isPaid && selectedIds.includes(row.propertyId)}
                            onChange={() => toggleSelect(row.propertyId)}
                            className="rounded border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed"
                          />
                        </td>
                      )}
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {row.propertyTitle}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {row.itemType}
                          </span>
                        </div>
                        {row.addressSummary && (
                          <div className="text-[11px] text-slate-500 mt-0.5 max-w-xs truncate">
                            {row.addressSummary}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800">
                          {row.ownerName || "—"}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {row.rentInDate ? formatDate(row.rentInDate) : "—"} →{" "}
                          {row.isCurrentlyRenting
                            ? "Present"
                            : row.rentOutDate
                            ? formatDate(row.rentOutDate)
                            : "Ended"}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-900">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={ed.grossRent}
                            onChange={(e) =>
                              setRowEdits((prev) => ({
                                ...prev,
                                [row.propertyId]: {
                                  ...ed,
                                  grossRent: e.target.value,
                                },
                              }))
                            }
                            className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs font-semibold"
                          />
                        ) : (
                          formatCurrency(row.grossRent)
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        {isEditing ? (
                          <div className="flex flex-col items-end gap-1">
                            <div className="flex items-center gap-1">
                              <select
                                value={ed.tdsMode}
                                onChange={(e) =>
                                  setRowEdits((prev) => ({
                                    ...prev,
                                    [row.propertyId]: {
                                      ...ed,
                                      tdsMode:
                                        e.target.value === "AMOUNT"
                                          ? "AMOUNT"
                                          : "PERCENTAGE",
                                    },
                                  }))
                                }
                                className="rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                              >
                                <option value="PERCENTAGE">%</option>
                                <option value="AMOUNT">₹</option>
                              </select>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={ed.tdsValue}
                                onChange={(e) =>
                                  setRowEdits((prev) => ({
                                    ...prev,
                                    [row.propertyId]: {
                                      ...ed,
                                      tdsValue: e.target.value,
                                    },
                                  }))
                                }
                                className="w-16 rounded border border-slate-300 px-1.5 py-1 text-right text-[11px]"
                              />
                            </div>
                            <span className="text-[10px] text-amber-700 font-medium">
                              TDS: {formatCurrency(liveEditTds)}
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="font-semibold text-amber-700">
                              {formatCurrency(row.tdsAmount)}
                            </div>
                            <div className="text-[10px] text-slate-500">{tdsLabel}</div>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-emerald-700">
                        {formatCurrency(isEditing ? liveEditNet : row.netRentPayable)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                            Maint ({formatCurrency(row.maintenanceAmount)}):{" "}
                            {row.maintenancePaidBy === "OWNER" ? "Owner" : "Org"}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                            Elec: {row.electricityPaidBy === "OWNER" ? "Owner" : "Org"}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                            Tax: {row.municipalTaxPaidBy === "OWNER" ? "Owner" : "Org"}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {isEditing ? (
                          <div className="space-y-1">
                            <select
                              value={ed.status}
                              onChange={(e) =>
                                setRowEdits((prev) => ({
                                  ...prev,
                                  [row.propertyId]: {
                                    ...ed,
                                    status:
                                      e.target.value === "PENDING"
                                        ? "PENDING"
                                        : "PAID",
                                  },
                                }))
                              }
                              className="rounded border border-slate-300 px-1.5 py-1 text-[11px] font-semibold"
                            >
                              <option value="PAID">PAID</option>
                              <option value="PENDING">PENDING</option>
                            </select>
                            {ed.status === "PAID" && (
                              <input
                                type="date"
                                value={ed.paidDate}
                                onChange={(e) =>
                                  setRowEdits((prev) => ({
                                    ...prev,
                                    [row.propertyId]: {
                                      ...ed,
                                      paidDate: e.target.value,
                                    },
                                  }))
                                }
                                className="block rounded border border-slate-300 px-1.5 py-0.5 text-[11px]"
                              />
                            )}
                          </div>
                        ) : (
                          <>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                isPaid
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-amber-50 text-amber-700 border border-amber-200"
                              }`}
                            >
                              {isPaid ? "PAID" : "PENDING"}
                            </span>
                            {isPaid ? (
                              <div className="text-[11px] text-slate-600 font-medium mt-0.5 whitespace-nowrap">
                                Paid Date:{" "}
                                {row.paidDate ? formatDate(row.paidDate) : "—"}
                              </div>
                            ) : canWrite ? (
                              <div className="mt-1">
                                <input
                                  type="date"
                                  value={perRowDates[row.propertyId] || bulkPaidDate}
                                  onChange={(e) =>
                                    setPerRowDates((prev) => ({
                                      ...prev,
                                      [row.propertyId]: e.target.value,
                                    }))
                                  }
                                  className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                                />
                              </div>
                            ) : null}
                          </>
                        )}
                      </td>
                      {canWrite && (
                        <td className="px-3 py-3 text-right">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void saveEditedRow(row)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                              >
                                <Save className="h-3 w-3" />
                                Save
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => cancelEditRow(row)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                                Cancel
                              </button>
                            </div>
                          ) : isPaid ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-200 border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-500 grayscale cursor-not-allowed select-none whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3 w-3 text-slate-500" />
                                Marked Paid
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  setEditingIds((prev) =>
                                    prev.includes(row.propertyId)
                                      ? prev
                                      : [...prev, row.propertyId]
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  void updateStatus([row.propertyId], "PAID")
                                }
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer"
                              >
                                Mark Paid
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  setEditingIds((prev) =>
                                    prev.includes(row.propertyId)
                                      ? prev
                                      : [...prev, row.propertyId]
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
