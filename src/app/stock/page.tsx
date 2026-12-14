"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs, {
  useResolvedSubTab,
} from "@/components/SectionSubTabs";
import { WorkspacePanelSkeleton } from "@/components/WorkspaceRouteSkeleton";
import InfoTooltip from "@/components/InfoTooltip";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import MobileFilterBar from "@/components/MobileFilterBar";
import ResponsiveModal from "@/components/ResponsiveModal";
import { useUrlQueryState } from "@/hooks/useUrlQueryState";

const StockVendorsPanel = dynamic(
  () => import("@/components/StockVendorsPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const StockExpensesPanel = dynamic(
  () => import("@/components/StockExpensesPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
import { downloadCsvFile, parseCsvText } from "@/lib/csv-utils";
import { canWriteAllOnRoute, canWriteOnRoute } from "@/lib/rbac";
import {
  Boxes,
  Plus,
  Tag,
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  AlertTriangle,
  PackageX,
  Download,
  Edit3,
  FileSpreadsheet,
  Trash2,
  History,
  Upload,
  X,
  CheckCircle2,
  IndianRupee,
} from "lucide-react";

interface StockCategory {
  id: string;
  name: string;
  slug: string;
  color: string;
  isSystem: boolean;
  _count?: { items: number };
}

interface StockItem {
  id: string;
  sku: string | null;
  name: string;
  categoryId: string;
  category: StockCategory;
  quantity: number;
  unit: string;
  minThreshold: number;
  unitCost: number;
  location: string | null;
  supplier: string | null;
  notes: string | null;
  updatedAt: string;
}

interface StockTransaction {
  id: string;
  type: "IN" | "OUT" | "ADJUST";
  quantity: number;
  previousQty: number;
  newQty: number;
  reason: string | null;
  performedBy: string | null;
  createdAt: string;
  item: {
    id: string;
    name: string;
    unit: string;
    category: { name: string; color: string };
  };
}

const COLOR_BADGES: Record<string, string> = {
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  blue: "bg-blue-50 text-blue-800 border-blue-200",
  emerald: "bg-emerald-50 text-emerald-800 border-emerald-200",
  violet: "bg-violet-50 text-violet-800 border-violet-200",
  indigo: "bg-indigo-50 text-indigo-800 border-indigo-200",
  rose: "bg-rose-50 text-rose-800 border-rose-200",
  cyan: "bg-cyan-50 text-cyan-800 border-cyan-200",
  slate: "bg-slate-100 text-slate-800 border-slate-300",
};

const COLOR_DOTS: Record<string, string> = {
  amber: "bg-amber-500",
  blue: "bg-blue-500",
  emerald: "bg-emerald-500",
  violet: "bg-violet-500",
  indigo: "bg-indigo-500",
  rose: "bg-rose-500",
  cyan: "bg-cyan-500",
  slate: "bg-slate-500",
};

function StockContent() {
  const activeTab = useResolvedSubTab("stock", "inventory");
  const { currentRouteAccess, isFullAccess, formatDateTime } =
    useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const canDirectWrite = isFullAccess || canWriteAllOnRoute(currentRouteAccess);
  const stockCsvInputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<StockItem[]>([]);
  const [categories, setCategories] = useState<StockCategory[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Views
  const [selectedCategory, setSelectedCategory] = useUrlQueryState(
    "category",
    "ALL"
  );
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "IN_STOCK" | "LOW" | "OUT"
  >("ALL");
  const [searchQuery, setSearchQuery] = useUrlQueryState("search", "");
  const [activeView, setActiveView] = useState<"INVENTORY" | "HISTORY">(
    activeTab === "history" ? "HISTORY" : "INVENTORY"
  );

  useEffect(() => {
    if (activeTab === "history") setActiveView("HISTORY");
    else if (activeTab === "inventory") setActiveView("INVENTORY");
  }, [activeTab]);

  // Add/Edit Item Modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItem | null>(null);
  const [itemForm, setItemForm] = useState({
    name: "",
    sku: "",
    categoryId: "",
    quantity: "0",
    unit: "pcs",
    minThreshold: "5",
    unitCost: "0",
    location: "",
    supplier: "",
    notes: "",
  });
  const [itemError, setItemError] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  // Add New Stock Label Modal
  const [showLabelModal, setShowLabelModal] = useState(false);
  const [labelName, setLabelName] = useState("");
  const [labelColor, setLabelColor] = useState("indigo");
  const [labelError, setLabelError] = useState("");
  const [savingLabel, setSavingLabel] = useState(false);

  // Stock In / Out Modal
  const [movementTarget, setMovementTarget] = useState<{
    item: StockItem;
    type: "IN" | "OUT";
  } | null>(null);
  const [movementQty, setMovementQty] = useState("1");
  const [movementReason, setMovementReason] = useState("");
  const [movementError, setMovementError] = useState("");
  const [savingMovement, setSavingMovement] = useState(false);
  const [stockNotice, setStockNotice] = useState("");

  const loadData = useCallback(async (silent = false) => {
    try {
      const res = await fetch("/api/stock/items");
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
        setCategories(data.categories || []);
        setTransactions(data.transactions || []);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
    const onRefresh = () => {
      void loadData(true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadData]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (selectedCategory !== "ALL" && item.categoryId !== selectedCategory) {
        return false;
      }
      if (statusFilter === "OUT" && item.quantity > 0) return false;
      if (
        statusFilter === "LOW" &&
        !(item.quantity > 0 && item.quantity <= item.minThreshold)
      ) {
        return false;
      }
      if (statusFilter === "IN_STOCK" && item.quantity <= item.minThreshold) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchSku = (item.sku || "").toLowerCase().includes(q);
        const matchLoc = (item.location || "").toLowerCase().includes(q);
        const matchSup = (item.supplier || "").toLowerCase().includes(q);
        const matchCat = item.category.name.toLowerCase().includes(q);
        if (!matchName && !matchSku && !matchLoc && !matchSup && !matchCat) {
          return false;
        }
      }
      return true;
    });
  }, [items, selectedCategory, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const scope =
      selectedCategory === "ALL"
        ? items
        : items.filter((i) => i.categoryId === selectedCategory);
    const totalItems = scope.length;
    const totalValue = scope.reduce(
      (sum, i) => sum + i.quantity * (i.unitCost || 0),
      0
    );
    const lowStock = scope.filter(
      (i) => i.quantity > 0 && i.quantity <= i.minThreshold
    ).length;
    const outOfStock = scope.filter((i) => i.quantity === 0).length;
    return { totalItems, totalValue, lowStock, outOfStock };
  }, [items, selectedCategory]);

  function openNewItemModal() {
    setEditingItem(null);
    setItemError("");
    const defaultCat =
      selectedCategory !== "ALL"
        ? selectedCategory
        : categories[0]?.id || "";
    setItemForm({
      name: "",
      sku: "",
      categoryId: defaultCat,
      quantity: "10",
      unit: "pcs",
      minThreshold: "5",
      unitCost: "0",
      location: "",
      supplier: "",
      notes: "",
    });
    setShowItemModal(true);
  }

  function openEditItemModal(item: StockItem) {
    setEditingItem(item);
    setItemError("");
    setItemForm({
      name: item.name,
      sku: item.sku || "",
      categoryId: item.categoryId,
      quantity: String(item.quantity),
      unit: item.unit,
      minThreshold: String(item.minThreshold),
      unitCost: String(item.unitCost || 0),
      location: item.location || "",
      supplier: item.supplier || "",
      notes: item.notes || "",
    });
    setShowItemModal(true);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setItemError("");
    setSavingItem(true);

    try {
      const payload = {
        name: itemForm.name,
        sku: itemForm.sku || null,
        categoryId: itemForm.categoryId,
        quantity: Number(itemForm.quantity || 0),
        unit: itemForm.unit || "pcs",
        minThreshold: Number(itemForm.minThreshold || 0),
        unitCost: Number(itemForm.unitCost || 0),
        location: itemForm.location || null,
        supplier: itemForm.supplier || null,
        notes: itemForm.notes || null,
      };

      const url = editingItem
        ? `/api/stock/items/${editingItem.id}`
        : "/api/stock/items";
      const method = editingItem ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setItemError(data.error || "Failed to save item");
      } else {
        setShowItemModal(false);
        if (data.pendingApproval && data.message) {
          setStockNotice(data.message);
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        }
        await loadData();
      }
    } catch {
      setItemError("Network error while saving item.");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleDeleteItem(item: StockItem) {
    if (!confirm(`Delete "${item.name}" permanently from stock?`)) return;
    const res = await fetch(`/api/stock/items/${item.id}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (data.pendingApproval && data.message) {
        setStockNotice(data.message);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      loadData();
    }
  }

  async function handleCreateLabel(e: React.FormEvent) {
    e.preventDefault();
    setLabelError("");
    setSavingLabel(true);
    try {
      const res = await fetch("/api/stock/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: labelName, color: labelColor }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLabelError(data.error || "Could not create stock label");
      } else {
        setLabelName("");
        setShowLabelModal(false);
        if (data.pendingApproval && data.message) {
          setStockNotice(data.message);
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        }
        await loadData();
        if (data.category?.id) {
          setSelectedCategory(data.category.id);
        }
      }
    } catch {
      setLabelError("Network error while creating stock label.");
    } finally {
      setSavingLabel(false);
    }
  }

  async function handleDeleteCategory(cat: StockCategory, e: React.MouseEvent) {
    e.stopPropagation();
    if (!confirm(`Delete custom stock label "${cat.name}"?`)) return;
    const res = await fetch(`/api/stock/categories?id=${cat.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Could not delete label");
    } else {
      if (selectedCategory === cat.id) setSelectedCategory("ALL");
      loadData();
    }
  }

  async function handleSaveMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!movementTarget) return;
    setMovementError("");
    setSavingMovement(true);

    try {
      const res = await fetch("/api/stock/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: movementTarget.item.id,
          type: movementTarget.type,
          quantity: Number(movementQty),
          reason: movementReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMovementError(data.error || "Failed to update stock");
      } else {
        setMovementTarget(null);
        setMovementQty("1");
        setMovementReason("");
        if (data.pendingApproval && data.message) {
          setStockNotice(data.message);
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        }
        await loadData();
      }
    } catch {
      setMovementError("Network error while updating stock.");
    } finally {
      setSavingMovement(false);
    }
  }

  function exportStockCSV() {
    const headers = [
      "SKU",
      "Item Name",
      "Stock Label",
      "Quantity",
      "Unit",
      "Min Threshold",
      "Status",
      "Unit Cost",
      "Total Value",
      "Location",
      "Supplier",
    ];
    const rows = filteredItems.map((i) => {
      const status =
        i.quantity === 0
          ? "Out of Stock"
          : i.quantity <= i.minThreshold
          ? "Low Stock"
          : "In Stock";
      return [
        i.sku || "",
        i.name,
        i.category.name,
        i.quantity,
        i.unit,
        i.minThreshold,
        status,
        i.unitCost || 0,
        (i.quantity * (i.unitCost || 0)).toFixed(2),
        i.location || "",
        i.supplier || "",
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(",");
    });

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stock-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadStockSampleCsv() {
    downloadCsvFile(
      "sample-stock-inventory-import.csv",
      [
        "Item Name",
        "SKU",
        "Category",
        "Quantity",
        "Unit",
        "Min Threshold",
        "Unit Cost",
        "Location",
        "Supplier",
        "Notes",
      ],
      [
        [
          "A4 Printing Paper 75 GSM (Ream)",
          "STN-A4-75",
          "Stationery",
          "40",
          "reams",
          "10",
          "265",
          "Store Room A",
          "Apex Office Supplies Pvt. Ltd.",
          "Standard office printer paper",
        ],
        [
          "Arabica Roasted Coffee Beans (1kg)",
          "PNT-COF-01",
          "Pantry",
          "12",
          "packs",
          "4",
          "850",
          "Pantry Cabinet 2",
          "FreshBean Pantry Services",
          "Cafeteria espresso machine supply",
        ],
      ]
    );
  }

  async function handleImportStockCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const { rows } = parseCsvText(text);
    if (rows.length === 0) {
      setStockNotice("No data rows found in the uploaded CSV.");
      return;
    }
    const res = await fetch("/api/stock/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: rows }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStockNotice(data.error || "Failed to import stock items CSV.");
      return;
    }
    setStockNotice(
      `Imported ${data.createdCount || 0} stock item(s) from CSV.`
    );
    await loadData();
  }

  return (
    <>
      <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
        <SectionSubTabs sectionId="stock" activeTab={activeTab} />

        {activeTab === "vendors" ? (
          <StockVendorsPanel />
        ) : activeTab === "expenses" ? (
          <StockExpensesPanel />
        ) : (
          <>
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Stock Management
              </h1>
              <InfoTooltip content="Track Pantry, Stationery, Housekeeping, Printing & custom stock labels in real time, import inventory in bulk, or manage stock vendors & attached bills." />
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Track Pantry, Stationery, Housekeeping, Printing & custom stock
              labels in real time
            </p>
          </div>

          {!isReadOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-ro-keep="true"
                onClick={handleDownloadStockSampleCsv}
                className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Download Sample CSV</span>
              </button>
              {canDirectWrite && (
                <>
                  <input
                    ref={stockCsvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleImportStockCsv}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => stockCsvInputRef.current?.click()}
                    className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Import CSV</span>
                  </button>
                </>
              )}
              <button
                type="button"
                data-ro-keep="true"
                onClick={exportStockCSV}
                className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={openNewItemModal}
                className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add Stock Item</span>
              </button>
            </div>
          )}
        </div>

        {stockNotice && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-between gap-3">
            <span>{stockNotice}</span>
            <button
              type="button"
              onClick={() => setStockNotice("")}
              className="text-amber-700 hover:text-amber-950 font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Stock Label Tabs: All Stock, Pantry, Stationery, Housekeeping, Printing + Custom + Add New Stock Label */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`h-8 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                selectedCategory === "ALL"
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Boxes className="w-3.5 h-3.5 shrink-0" />
              <span>All Stock</span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-md ${
                  selectedCategory === "ALL"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {items.length}
              </span>
            </button>

            {categories.map((cat) => {
              const isSelected = selectedCategory === cat.id;
              const count = items.filter((i) => i.categoryId === cat.id).length;
              const dotClass = COLOR_DOTS[cat.color] || COLOR_DOTS.indigo;

              return (
                <div key={cat.id} className="relative inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`h-8 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                      isSelected
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isSelected ? "bg-white" : dotClass
                      }`}
                    />
                    <span>{cat.name}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-md ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {count}
                    </span>
                    {!isReadOnly && !cat.isSystem && count === 0 && (
                      <span
                        onClick={(e) => handleDeleteCategory(cat, e)}
                        title="Delete empty custom label"
                        className={`ml-0.5 p-0.5 rounded hover:bg-rose-500 hover:text-white ${
                          isSelected ? "text-indigo-100" : "text-slate-400"
                        }`}
                      >
                        <X className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                </div>
              );
            })}

            {/* Add New Stock Label Button */}
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  setLabelError("");
                  setLabelName("");
                  setShowLabelModal(true);
                }}
                className="h-8 px-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-50 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ml-auto"
              >
                <Tag className="w-3.5 h-3.5 shrink-0" />
                <span>+ Add New Stock Label</span>
              </button>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`text-left p-4 rounded-2xl bg-white border transition cursor-pointer ${
              statusFilter === "ALL"
                ? "border-indigo-500 ring-2 ring-indigo-500/10"
                : "border-slate-200/80 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
              <span>Total Items</span>
              <Boxes className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2">
              {stats.totalItems}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              In selected label view
            </div>
          </button>

          <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
              <span>Stock Value</span>
              <IndianRupee className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2">
              ₹{stats.totalValue.toLocaleString("en-IN")}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Estimated inventory cost
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === "LOW" ? "ALL" : "LOW")
            }
            className={`text-left p-4 rounded-2xl bg-white border transition cursor-pointer ${
              statusFilter === "LOW"
                ? "border-amber-500 ring-2 ring-amber-500/15"
                : "border-slate-200/80 hover:border-amber-300"
            }`}
          >
            <div className="flex items-center justify-between text-amber-700 text-xs font-semibold uppercase tracking-wider">
              <span>Low Stock Alert</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-amber-600 mt-2">
              {stats.lowStock}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Click to filter low stock
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === "OUT" ? "ALL" : "OUT")
            }
            className={`text-left p-4 rounded-2xl bg-white border transition cursor-pointer ${
              statusFilter === "OUT"
                ? "border-rose-500 ring-2 ring-rose-500/15"
                : "border-slate-200/80 hover:border-rose-300"
            }`}
          >
            <div className="flex items-center justify-between text-rose-700 text-xs font-semibold uppercase tracking-wider">
              <span>Out of Stock</span>
              <PackageX className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-bold text-rose-600 mt-2">
              {stats.outOfStock}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Needs immediate restock
            </div>
          </button>
        </div>

        {/* Search, Status Filter & View Switcher */}
        <MobileFilterBar
          activeFilterCount={
            (statusFilter !== "ALL" ? 1 : 0) +
            (selectedCategory !== "ALL" ? 1 : 0)
          }
          searchSlot={
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item name, SKU, storage location, supplier..."
                className="w-full h-8 pl-9 pr-3.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          }
          primaryActionSlot={
            !isReadOnly ? (
              <button
                type="button"
                onClick={openNewItemModal}
                className="sm:hidden h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add</span>
              </button>
            ) : undefined
          }
        >
          {activeView === "INVENTORY" && (
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "ALL" | "IN_STOCK" | "LOW" | "OUT"
                )
              }
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
            >
              <option value="ALL">All Status</option>
              <option value="IN_STOCK">Healthy Stock</option>
              <option value="LOW">Low Stock</option>
              <option value="OUT">Out of Stock</option>
            </select>
          )}

          <div className="inline-flex items-center h-8 p-0.5 rounded-xl bg-slate-200/70 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView("INVENTORY")}
              className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeView === "INVENTORY"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Boxes className="w-3.5 h-3.5 shrink-0" />
              <span>Inventory Items</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView("HISTORY")}
              className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeView === "HISTORY"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>Stock In/Out History</span>
            </button>
          </div>
        </MobileFilterBar>

        {/* Inventory Table OR History Log */}
        {activeView === "INVENTORY" ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Loading stock inventory...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Boxes className="w-10 h-10 text-slate-300 mx-auto" />
                <div className="text-base font-semibold text-slate-700">
                  No stock items match your filter
                </div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Add a new item to this stock label or clear your search/status
                  filters to view all inventory.
                </p>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={openNewItemModal}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    + Add First Stock Item
                  </button>
                )}
              </div>
            ) : (
              <ScrollableTableWrapper>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                      <th className="py-3.5 px-4 sticky left-0 z-20 bg-slate-50 border-r border-slate-200/60">
                        Item & SKU
                      </th>
                      <th className="py-3.5 px-4">Stock Label</th>
                      <th className="py-3.5 px-4">Available Qty</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Location / Vendor</th>
                      {!isReadOnly && (
                        <th className="py-3.5 px-4 text-right">
                          Quick Stock In / Out & Actions
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredItems.map((item) => {
                      const isOut = item.quantity === 0;
                      const isLow =
                        !isOut && item.quantity <= item.minThreshold;
                      const badgeStyle =
                        COLOR_BADGES[item.category.color] ||
                        COLOR_BADGES.indigo;

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/60 transition"
                        >
                          <td className="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-slate-100">
                            <div className="font-semibold text-slate-900">
                              {item.name}
                            </div>
                            <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                              {item.sku && (
                                <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">
                                  {item.sku}
                                </span>
                              )}
                              {item.unitCost > 0 && (
                                <span>
                                  ₹{item.unitCost}/{item.unit}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium border whitespace-nowrap ${badgeStyle}`}
                            >
                              {item.category.name}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-bold text-slate-900 text-base">
                              {item.quantity}{" "}
                              <span className="text-xs font-normal text-slate-500">
                                {item.unit}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Min alert: {item.minThreshold} {item.unit}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {isOut ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
                                <PackageX className="w-3 h-3 shrink-0" />
                                Out of Stock
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Low Stock
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                In Stock
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-xs text-slate-600 min-w-[140px]">
                            <div>{item.location || "—"}</div>
                            {item.supplier && (
                              <div className="text-slate-400 mt-0.5">
                                {item.supplier}
                              </div>
                            )}
                          </td>

                          {!isReadOnly && (
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMovementError("");
                                    setMovementQty("1");
                                    setMovementReason("");
                                    setMovementTarget({ item, type: "IN" });
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
                                >
                                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                                  <span>In</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={item.quantity <= 0}
                                  onClick={() => {
                                    setMovementError("");
                                    setMovementQty("1");
                                    setMovementReason("");
                                    setMovementTarget({ item, type: "OUT" });
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 disabled:opacity-40 text-amber-800 border border-amber-200 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                  <span>Out</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditItemModal(item)}
                                  title="Edit item"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(item)}
                                  title="Delete item"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ScrollableTableWrapper>
            )}
          </div>
        ) : (
          /* Stock Movement History Table */
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            <ScrollableTableWrapper>
              <table className="w-full min-w-[780px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                    <th className="py-3.5 px-4 sticky left-0 z-20 bg-slate-50 border-r border-slate-200/60">
                      Date & Time
                    </th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Item</th>
                    <th className="py-3.5 px-4">Qty Change</th>
                    <th className="py-3.5 px-4">Balance</th>
                    <th className="py-3.5 px-4">Reason / Remarks</th>
                    <th className="py-3.5 px-4">Recorded By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {transactions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 text-center text-slate-500"
                      >
                        No stock movements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap sticky left-0 z-10 bg-white border-r border-slate-100">
                          {formatDateTime(tx.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap ${
                              tx.type === "IN"
                                ? "bg-emerald-50 text-emerald-700"
                                : tx.type === "OUT"
                                ? "bg-amber-50 text-amber-800"
                                : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {tx.type === "IN"
                              ? "STOCK IN"
                              : tx.type === "OUT"
                              ? "STOCK OUT"
                              : "ADJUSTED"}
                          </span>
                        </td>
                        <td className="py-3 px-4 min-w-[160px]">
                          <div className="font-medium text-slate-900">
                            {tx.item?.name}
                          </div>
                          <div className="text-xs text-slate-400">
                            {tx.item?.category?.name}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold whitespace-nowrap">
                          {tx.type === "IN" ? "+" : tx.type === "OUT" ? "-" : "±"}
                          {tx.quantity} {tx.item?.unit}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {tx.previousQty} →{" "}
                          <span className="font-semibold text-slate-900">
                            {tx.newQty} {tx.item?.unit}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 min-w-[160px]">
                          {tx.reason || "—"}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                          {tx.performedBy || "Admin"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ScrollableTableWrapper>
          </div>
        )}
          </>
        )}
      </div>

      {/* Modal 1: Add New Stock Label */}
      <ResponsiveModal
        open={showLabelModal}
        onClose={() => setShowLabelModal(false)}
        title={
          <span className="inline-flex items-center gap-2">
            <Tag className="w-5 h-5 text-indigo-600" />
            <span>Add New Stock Label</span>
          </span>
        }
        size="md"
      >
        <form onSubmit={handleCreateLabel} className="space-y-4">
          {labelError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {labelError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Stock Label Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., IT Hardware Stock, Medical Kit Stock"
              value={labelName}
              onChange={(e) => setLabelName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              Badge Color
            </label>
            <div className="flex flex-wrap gap-2">
              {Object.keys(COLOR_DOTS).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setLabelColor(c)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium capitalize flex items-center gap-1.5 cursor-pointer ${
                    labelColor === c
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${COLOR_DOTS[c]}`}
                  />
                  <span>{c}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowLabelModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingLabel}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              {savingLabel ? "Creating..." : "Create Stock Label"}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      {/* Modal 2: Add / Edit Stock Item */}
      {showItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                {editingItem ? "Edit Stock Item" : "Add New Stock Item"}
              </h3>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveItem}
              className="p-6 space-y-4 max-h-[82vh] overflow-y-auto"
            >
              {itemError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {itemError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., A4 Copier Paper (500 Sheets)"
                    value={itemForm.name}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, name: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Stock Label / Category *
                  </label>
                  <select
                    required
                    value={itemForm.categoryId}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, categoryId: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    SKU / Item Code
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., PRT-005"
                    value={itemForm.sku}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, sku: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Current Quantity *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={itemForm.quantity}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, quantity: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Unit
                  </label>
                  <select
                    value={itemForm.unit}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, unit: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    <option value="pcs">pcs</option>
                    <option value="packs">packs</option>
                    <option value="boxes">boxes</option>
                    <option value="reams">reams</option>
                    <option value="kg">kg</option>
                    <option value="liters">liters</option>
                    <option value="cans">cans</option>
                    <option value="rolls">rolls</option>
                    <option value="sets">sets</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Low Stock Alert Threshold
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={itemForm.minThreshold}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, minThreshold: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Unit Cost (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={itemForm.unitCost}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, unitCost: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Storage Location
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Pantry Cabinet A"
                    value={itemForm.location}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, location: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Vendor / Supplier
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Metro Wholesale"
                    value={itemForm.supplier}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, supplier: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium cursor-pointer"
                >
                  {savingItem
                    ? "Saving..."
                    : editingItem
                    ? "Save Changes"
                    : "Add Item"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Quick Stock IN / Stock OUT */}
      <ResponsiveModal
        open={Boolean(movementTarget)}
        onClose={() => setMovementTarget(null)}
        title={
          movementTarget?.type === "IN"
            ? "Receive Stock (+ In)"
            : "Issue / Deduct Stock (- Out)"
        }
        subtitle={
          movementTarget
            ? `${movementTarget.item.name} • Current: ${movementTarget.item.quantity} ${movementTarget.item.unit}`
            : undefined
        }
        size="md"
      >
        {movementTarget && (
          <form onSubmit={handleSaveMovement} className="space-y-4">
            {movementError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {movementError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Quantity ({movementTarget.item.unit}) *
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                max={
                  movementTarget.type === "OUT"
                    ? movementTarget.item.quantity
                    : undefined
                }
                required
                value={movementQty}
                onChange={(e) => setMovementQty(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-base font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Reason / Department Note
              </label>
              <input
                type="text"
                placeholder={
                  movementTarget.type === "IN"
                    ? "e.g., Monthly vendor restock"
                    : "e.g., Issued to 2nd Floor / Pantry refill"
                }
                value={movementReason}
                onChange={(e) => setMovementReason(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMovementTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMovement}
                className={`px-4 py-2 rounded-xl text-white text-sm font-medium cursor-pointer ${
                  movementTarget.type === "IN"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {savingMovement
                  ? "Updating..."
                  : movementTarget.type === "IN"
                  ? "Confirm Stock In"
                  : "Confirm Stock Out"}
              </button>
            </div>
          </form>
        )}
      </ResponsiveModal>
    </>
  );
}

export default function StockPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-10 text-center text-sm text-slate-500">
            Loading stock workspace...
          </div>
        }
      >
        <StockContent />
      </Suspense>
    </AppShell>
  );
}
