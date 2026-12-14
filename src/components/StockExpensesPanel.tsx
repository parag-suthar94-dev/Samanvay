"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Download,
  Edit3,
  IndianRupee,
  Landmark,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import InfoTooltip from "@/components/InfoTooltip";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  computeAdvanceBalance,
  computeExpenseSummary,
  DAILY_SPEND_QUICK_ITEMS,
  EXPENSE_CATEGORIES,
  EXPENSE_ENTRY_TYPES,
  EXPENSE_PAYMENT_MODES,
  EXPENSE_QUICK_TEMPLATES,
  EXPENSE_STATUSES,
  exportExpensesToCsv,
  getExpenseCategoryLabel,
  getExpenseStatusLabel,
  getNextExpenseStatus,
  getPaymentModeLabel,
  groupSpendItemsByDate,
  normalizeExpenseCategory,
  normalizeExpenseEntryType,
  normalizeExpenseStatus,
  normalizePaymentMode,
  parseSpendItems,
  parseTopUps,
  PAYEE_ROLE_PRESETS,
  type ExpenseCategory,
  type ExpenseEntryType,
  type ExpensePaymentMode,
  type ExpenseQuickTemplate,
  type ExpenseSpendItem,
  type ExpenseStatus,
  type ExpenseSummary,
  type StockExpenseRecord,
} from "@/lib/stock-expenses";

const MODE_BADGE_STYLES: Record<
  ExpensePaymentMode,
  { badge: string; iconBg: string; label: string }
> = {
  CASH: {
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
    iconBg: "text-emerald-600",
    label: "Cash",
  },
  UPI: {
    badge: "bg-violet-50 text-violet-800 border-violet-200",
    iconBg: "text-violet-600",
    label: "UPI",
  },
  CARD: {
    badge: "bg-sky-50 text-sky-800 border-sky-200",
    iconBg: "text-sky-600",
    label: "Card",
  },
  BANK_TRANSFER: {
    badge: "bg-amber-50 text-amber-800 border-amber-200",
    iconBg: "text-amber-600",
    label: "Bank Transfer",
  },
};

const CATEGORY_BADGE_STYLES: Record<ExpenseCategory, string> = {
  HOUSEKEEPING: "bg-teal-50 text-teal-800 border-teal-200",
  PANTRY: "bg-amber-50 text-amber-800 border-amber-200",
  STATIONERY: "bg-blue-50 text-blue-800 border-blue-200",
  MAINTENANCE: "bg-rose-50 text-rose-800 border-rose-200",
  CONVEYANCE: "bg-cyan-50 text-cyan-800 border-cyan-200",
  UTILITIES: "bg-indigo-50 text-indigo-800 border-indigo-200",
  PRINTING: "bg-purple-50 text-purple-800 border-purple-200",
  MISC: "bg-slate-100 text-slate-700 border-slate-300",
};

const STATUS_BADGE_STYLES: Record<ExpenseStatus, string> = {
  RECORDED: "bg-slate-100 text-slate-700 border-slate-200",
  APPROVED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  REIMBURSED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  OPEN: "bg-amber-50 text-amber-800 border-amber-200",
  SETTLED: "bg-teal-50 text-teal-800 border-teal-200",
};

function PaymentModeIcon({
  mode,
  className = "w-3.5 h-3.5",
}: {
  mode: ExpensePaymentMode;
  className?: string;
}) {
  if (mode === "CASH") return <Banknote className={className} />;
  if (mode === "UPI") return <Smartphone className={className} />;
  if (mode === "CARD") return <CreditCard className={className} />;
  return <Landmark className={className} />;
}

function StatusIcon({
  status,
  className = "w-3 h-3",
}: {
  status: ExpenseStatus;
  className?: string;
}) {
  if (status === "REIMBURSED" || status === "SETTLED") {
    return <CheckCircle2 className={className} />;
  }
  if (status === "APPROVED") return <BadgeCheck className={className} />;
  if (status === "OPEN") return <Coins className={className} />;
  return <Clock className={className} />;
}

function formatInr(value: number): string {
  return `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function isPresetRole(role: string): boolean {
  return (PAYEE_ROLE_PRESETS as readonly string[]).includes(role) && role !== "Other";
}

interface ExpenseFormState {
  entryType: ExpenseEntryType;
  date: string;
  title: string;
  category: ExpenseCategory;
  paymentMode: ExpensePaymentMode;
  paidTo: string;
  roleSelect: string;
  customRole: string;
  purpose: string;
  amount: string;
  paymentRef: string;
  paidBy: string;
  billNumber: string;
  status: ExpenseStatus;
  notes: string;
}

function createEmptyForm(
  defaultPaidBy = "",
  entryType: ExpenseEntryType = "DIRECT"
): ExpenseFormState {
  return {
    entryType,
    date: todayIso(),
    title: "",
    category: entryType === "ADVANCE" ? "PANTRY" : "HOUSEKEEPING",
    paymentMode: "CASH",
    paidTo: "",
    roleSelect: entryType === "ADVANCE" ? "Office Boy" : "Sweeper",
    customRole: "",
    purpose: "",
    amount: "",
    paymentRef: "",
    paidBy: defaultPaidBy,
    billNumber: "",
    status: entryType === "ADVANCE" ? "OPEN" : "RECORDED",
    notes: "",
  };
}

interface SpendItemFormState {
  date: string;
  item: string;
  where: string;
  amount: string;
  paymentMode: ExpensePaymentMode;
  notes: string;
}

function createEmptySpendForm(): SpendItemFormState {
  return {
    date: todayIso(),
    item: "",
    where: "",
    amount: "",
    paymentMode: "CASH",
    notes: "",
  };
}

interface TopUpFormState {
  date: string;
  amount: string;
  paymentMode: ExpensePaymentMode;
  paymentRef: string;
  notes: string;
}

function createEmptyTopUpForm(): TopUpFormState {
  return {
    date: todayIso(),
    amount: "500",
    paymentMode: "CASH",
    paymentRef: "",
    notes: "",
  };
}

export default function StockExpensesPanel() {
  const {
    user,
    isFullAccess,
    currentRouteAccess,
    activeOrganizationId,
    formatDate,
  } = useWorkspaceSession();
  const canWrite = isFullAccess || canWriteOnRoute(currentRouteAccess);

  const [expenses, setExpenses] = useState<StockExpenseRecord[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary>(() =>
    computeExpenseSummary([])
  );
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [entryTypeFilter, setEntryTypeFilter] = useState<"ALL" | ExpenseEntryType>(
    "ALL"
  );
  const [modeFilter, setModeFilter] = useState<"ALL" | ExpensePaymentMode>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | ExpenseCategory>(
    "ALL"
  );
  const [statusFilter, setStatusFilter] = useState<"ALL" | ExpenseStatus>("ALL");
  const [monthFilter, setMonthFilter] = useState("");

  // Add / Edit Expense or Advance Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<StockExpenseRecord | null>(
    null
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState<ExpenseFormState>(() =>
    createEmptyForm(user?.name || "")
  );

  // Cycling status state
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Interactive Daily Spend Ledger Drawer state
  const [selectedAdvance, setSelectedAdvance] =
    useState<StockExpenseRecord | null>(null);
  const [drawerTab, setDrawerTab] = useState<"spend" | "topup" | "settle">("spend");
  const [drawerError, setDrawerError] = useState("");
  const [drawerNotice, setDrawerNotice] = useState("");
  const [drawerBusy, setDrawerBusy] = useState(false);

  // Fast inline "Log Daily Spend" form
  const [spendForm, setSpendForm] = useState<SpendItemFormState>(
    createEmptySpendForm
  );

  // Inline edit spend item state
  const [editingSpendId, setEditingSpendId] = useState<string | null>(null);
  const [editSpendForm, setEditSpendForm] = useState<SpendItemFormState>(
    createEmptySpendForm
  );

  // Top-Up form state
  const [showTopUpForm, setShowTopUpForm] = useState(false);
  const [topUpForm, setTopUpForm] = useState<TopUpFormState>(createEmptyTopUpForm);

  // Settle form state
  const [showSettleForm, setShowSettleForm] = useState(false);
  const [settleReturned, setSettleReturned] = useState("0");
  const [settleNotes, setSettleNotes] = useState("");

  const loadExpenses = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        if (entryTypeFilter !== "ALL") params.set("entryType", entryTypeFilter);
        if (modeFilter !== "ALL") params.set("paymentMode", modeFilter);
        if (categoryFilter !== "ALL") params.set("category", categoryFilter);
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (monthFilter) params.set("month", monthFilter);
        if (search.trim()) params.set("q", search.trim());

        const qs = params.toString();
        const res = await fetch(`/api/stock/expenses${qs ? `?${qs}` : ""}`);
        if (res.ok) {
          const data = await res.json();
          const rows: StockExpenseRecord[] = data.expenses || [];
          setExpenses(rows);
          setSummary(data.summary || computeExpenseSummary(rows));
          setSelectedAdvance((prev) => {
            if (!prev) return null;
            const match = rows.find((r) => r.id === prev.id);
            return match || prev;
          });
        } else {
          const err = await res.json().catch(() => ({}));
          setErrorMsg(err.error || "Failed to load expenses.");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [entryTypeFilter, modeFilter, categoryFilter, statusFilter, monthFilter, search]
  );

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses, activeOrganizationId]);

  useEffect(() => {
    const onRefresh = () => {
      void loadExpenses(true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadExpenses]);

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        search.trim() ||
          entryTypeFilter !== "ALL" ||
          modeFilter !== "ALL" ||
          categoryFilter !== "ALL" ||
          statusFilter !== "ALL" ||
          monthFilter
      ),
    [search, entryTypeFilter, modeFilter, categoryFilter, statusFilter, monthFilter]
  );

  function clearAllFilters() {
    setSearch("");
    setEntryTypeFilter("ALL");
    setModeFilter("ALL");
    setCategoryFilter("ALL");
    setStatusFilter("ALL");
    setMonthFilter("");
  }

  // Advance floats prioritized: OPEN first, then SETTLED
  const advanceExpenses = useMemo(() => {
    return expenses
      .filter((e) => normalizeExpenseEntryType(e.entryType, "DIRECT") === "ADVANCE")
      .slice()
      .sort((a, b) => {
        const aOpen = normalizeExpenseStatus(a.status, "OPEN") === "OPEN" ? 0 : 1;
        const bOpen = normalizeExpenseStatus(b.status, "OPEN") === "OPEN" ? 0 : 1;
        if (aOpen !== bOpen) return aOpen - bOpen;
        return String(b.date).localeCompare(String(a.date));
      });
  }, [expenses]);

  const showActionsColumn = useMemo(
    () => canWrite || advanceExpenses.length > 0,
    [canWrite, advanceExpenses.length]
  );

  function openNewExpense(template?: ExpenseQuickTemplate) {
    setEditingExpense(null);
    setFormError("");
    const base = createEmptyForm(user?.name || "", "DIRECT");
    if (template) {
      const roleMatch = isPresetRole(template.recipientRole);
      base.title = template.title;
      base.category = template.category;
      base.paymentMode = template.paymentMode;
      base.roleSelect = roleMatch ? template.recipientRole : "Other";
      base.customRole = roleMatch ? "" : template.recipientRole;
      base.purpose = template.purpose;
    }
    setForm(base);
    setShowModal(true);
  }

  function openNewAdvance(presetOfficeBoy = false) {
    setEditingExpense(null);
    setFormError("");
    const base = createEmptyForm(user?.name || "", "ADVANCE");
    if (presetOfficeBoy) {
      base.title = "Office Boy Daily Float";
      base.category = "PANTRY";
      base.paymentMode = "CASH";
      base.roleSelect = "Office Boy";
      base.customRole = "";
      base.amount = "500";
      base.purpose = "Daily Office Milk & Petty Errands";
      base.status = "OPEN";
    }
    setForm(base);
    setShowModal(true);
  }

  function openEditExpense(exp: StockExpenseRecord) {
    setEditingExpense(exp);
    setFormError("");
    const entryType = normalizeExpenseEntryType(exp.entryType, "DIRECT");
    const rawRole = (exp.recipientRole || "").trim();
    const matchesPreset = rawRole ? isPresetRole(rawRole) : false;
    setForm({
      entryType,
      date: exp.date,
      title: exp.title,
      category: normalizeExpenseCategory(exp.category, "MISC"),
      paymentMode: normalizePaymentMode(exp.paymentMode),
      paidTo: exp.paidTo,
      roleSelect: rawRole ? (matchesPreset ? rawRole : "Other") : "Other",
      customRole: rawRole && !matchesPreset ? rawRole : "",
      purpose: exp.purpose,
      amount: String(exp.amount),
      paymentRef: exp.paymentRef || "",
      paidBy: exp.paidBy || "",
      billNumber: exp.billNumber || "",
      status: normalizeExpenseStatus(
        exp.status,
        entryType === "ADVANCE" ? "OPEN" : "RECORDED"
      ),
      notes: exp.notes || "",
    });
    setShowModal(true);
  }

  function openAdvanceLedger(
    exp: StockExpenseRecord,
    initialFocus: "spend" | "topup" | "settle" = "spend"
  ) {
    const bal = computeAdvanceBalance(exp);
    setSelectedAdvance(exp);
    setDrawerTab(initialFocus);
    setDrawerError("");
    setDrawerNotice("");
    setEditingSpendId(null);
    setSpendForm(createEmptySpendForm());
    setTopUpForm(createEmptyTopUpForm());
    setShowTopUpForm(initialFocus === "topup");
    setShowSettleForm(initialFocus === "settle");
    setSettleReturned(String(bal.balanceInHand));
    setSettleNotes(exp.notes || "");
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const numericAmount = Number(form.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError("Please enter a valid amount greater than ₹0.");
      return;
    }

    const resolvedRole =
      form.roleSelect === "Other"
        ? form.customRole.trim() || "Other"
        : form.roleSelect.trim();

    setSaving(true);
    try {
      const payload = {
        entryType: form.entryType,
        date: form.date,
        title: form.title.trim(),
        category: form.category,
        paymentMode: form.paymentMode,
        paidTo: form.paidTo.trim(),
        recipientRole: resolvedRole || null,
        purpose: form.purpose.trim(),
        amount: numericAmount,
        paymentRef: form.paymentRef.trim() || null,
        paidBy: form.paidBy.trim() || null,
        billNumber: form.billNumber.trim() || null,
        status: form.status,
        notes: form.notes.trim() || null,
      };

      const url = editingExpense
        ? `/api/stock/expenses/${editingExpense.id}`
        : "/api/stock/expenses";
      const method = editingExpense ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Failed to save entry.");
        return;
      }

      if (editingExpense && selectedAdvance?.id === editingExpense.id && data.expense) {
        setSelectedAdvance(data.expense);
      }

      setShowModal(false);
      const isAdvance = form.entryType === "ADVANCE";
      setNotice(
        editingExpense
          ? `Updated ${isAdvance ? "petty cash float" : "expense"} "${payload.title}" (${formatInr(numericAmount)}).`
          : isAdvance
          ? `Issued ${getPaymentModeLabel(payload.paymentMode)} petty cash float "${payload.title}" (${formatInr(numericAmount)}) to ${payload.paidTo}.`
          : `Recorded ${getPaymentModeLabel(payload.paymentMode)} expense "${payload.title}" (${formatInr(numericAmount)}).`
      );
      await loadExpenses(true);
    } finally {
      setSaving(false);
    }
  }

  async function handleCycleStatus(exp: StockExpenseRecord) {
    if (!canWrite || updatingId) return;
    const entryType = normalizeExpenseEntryType(exp.entryType, "DIRECT");
    const nextStatus = getNextExpenseStatus(exp.status, entryType);
    setUpdatingId(exp.id);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/stock/expenses/${exp.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to update status.");
        return;
      }
      if (selectedAdvance?.id === exp.id && data.expense) {
        setSelectedAdvance(data.expense);
      }
      setNotice(
        `Marked "${exp.title}" as ${getExpenseStatusLabel(nextStatus)}.`
      );
      await loadExpenses(true);
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleDeleteExpense(exp: StockExpenseRecord) {
    const isAdvance =
      normalizeExpenseEntryType(exp.entryType, "DIRECT") === "ADVANCE";
    if (
      !confirm(
        `Delete ${isAdvance ? "petty cash float" : "expense"} "${exp.title}" (${formatInr(exp.amount)} ${isAdvance ? "given to" : "paid to"} ${exp.paidTo})?`
      )
    ) {
      return;
    }
    setErrorMsg("");
    const res = await fetch(`/api/stock/expenses/${exp.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (selectedAdvance?.id === exp.id) {
        setSelectedAdvance(null);
      }
      setNotice(`Removed "${exp.title}".`);
      await loadExpenses(true);
    } else {
      const err = await res.json().catch(() => ({}));
      setErrorMsg(err.error || "Failed to delete entry.");
    }
  }

  // Ledger Drawer Mutations
  async function mutateSelectedAdvance(
    payload: Record<string, unknown>,
    successText: string
  ): Promise<StockExpenseRecord | null> {
    if (!selectedAdvance) return null;
    setDrawerBusy(true);
    setDrawerError("");
    setDrawerNotice("");
    try {
      const res = await fetch(`/api/stock/expenses/${selectedAdvance.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setDrawerError(data.error || "Failed to update petty cash ledger.");
        return null;
      }
      const updated: StockExpenseRecord = data.expense;
      setSelectedAdvance(updated);
      setDrawerNotice(successText);
      await loadExpenses(true);
      return updated;
    } finally {
      setDrawerBusy(false);
    }
  }

  async function handleAddSpendItem(e: React.FormEvent) {
    e.preventDefault();
    const numericAmount = Number(spendForm.amount);
    if (!spendForm.item.trim()) {
      setDrawerError("Please enter what was used / purchased.");
      return;
    }
    if (!spendForm.where.trim()) {
      setDrawerError("Please enter where / shop / vendor name.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setDrawerError("Please enter a valid spend amount greater than ₹0.");
      return;
    }

    const updated = await mutateSelectedAdvance(
      {
        action: "ADD_SPEND_ITEM",
        date: spendForm.date,
        item: spendForm.item.trim(),
        where: spendForm.where.trim(),
        amount: numericAmount,
        paymentMode: spendForm.paymentMode,
        notes: spendForm.notes.trim(),
      },
      `Logged ${spendForm.item.trim()} (${formatInr(numericAmount)} at ${spendForm.where.trim()}).`
    );

    if (updated) {
      setSpendForm((prev) => ({
        ...prev,
        item: "",
        where: "",
        amount: "",
        notes: "",
      }));
      const bal = computeAdvanceBalance(updated);
      setSettleReturned(String(bal.balanceInHand));
    }
  }

  function startEditSpendItem(item: ExpenseSpendItem) {
    setEditingSpendId(item.id);
    setDrawerError("");
    setEditSpendForm({
      date: item.date,
      item: item.item,
      where: item.where,
      amount: String(item.amount),
      paymentMode: normalizePaymentMode(item.paymentMode),
      notes: item.notes || "",
    });
  }

  async function handleSaveEditSpendItem(itemId: string) {
    const numericAmount = Number(editSpendForm.amount);
    if (!editSpendForm.item.trim() || !editSpendForm.where.trim()) {
      setDrawerError("Item and Where / Shop are required.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setDrawerError("Spend amount must be greater than ₹0.");
      return;
    }

    const updated = await mutateSelectedAdvance(
      {
        action: "UPDATE_SPEND_ITEM",
        itemId,
        date: editSpendForm.date,
        item: editSpendForm.item.trim(),
        where: editSpendForm.where.trim(),
        amount: numericAmount,
        paymentMode: editSpendForm.paymentMode,
        notes: editSpendForm.notes.trim(),
      },
      `Updated "${editSpendForm.item.trim()}" (${formatInr(numericAmount)}).`
    );

    if (updated) {
      setEditingSpendId(null);
      const bal = computeAdvanceBalance(updated);
      setSettleReturned(String(bal.balanceInHand));
    }
  }

  async function handleDeleteSpendItem(item: ExpenseSpendItem) {
    if (!confirm(`Remove daily spend "${item.item}" (${formatInr(item.amount)})?`)) {
      return;
    }
    const updated = await mutateSelectedAdvance(
      {
        action: "DELETE_SPEND_ITEM",
        itemId: item.id,
      },
      `Removed "${item.item}" (${formatInr(item.amount)}).`
    );
    if (updated) {
      if (editingSpendId === item.id) setEditingSpendId(null);
      const bal = computeAdvanceBalance(updated);
      setSettleReturned(String(bal.balanceInHand));
    }
  }

  async function handleAddTopUp(e: React.FormEvent) {
    e.preventDefault();
    const numericAmount = Number(topUpForm.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setDrawerError("Please enter a valid top-up amount greater than ₹0.");
      return;
    }

    const updated = await mutateSelectedAdvance(
      {
        action: "ADD_TOP_UP",
        date: topUpForm.date,
        amount: numericAmount,
        paymentMode: topUpForm.paymentMode,
        paymentRef: topUpForm.paymentRef.trim(),
        notes: topUpForm.notes.trim(),
      },
      `Added ${formatInr(numericAmount)} top-up cash handover.`
    );

    if (updated) {
      setTopUpForm(createEmptyTopUpForm());
      setShowTopUpForm(false);
      const bal = computeAdvanceBalance(updated);
      setSettleReturned(String(bal.balanceInHand));
    }
  }

  async function handleDeleteTopUp(topUpId: string, amount: number) {
    if (!confirm(`Delete cash top-up of ${formatInr(amount)}?`)) return;
    const updated = await mutateSelectedAdvance(
      {
        action: "DELETE_TOP_UP",
        topUpId,
      },
      `Removed top-up of ${formatInr(amount)}.`
    );
    if (updated) {
      const bal = computeAdvanceBalance(updated);
      setSettleReturned(String(bal.balanceInHand));
    }
  }

  async function handleSettleFloat(e: React.FormEvent) {
    e.preventDefault();
    const returned = Number(settleReturned);
    if (!Number.isFinite(returned) || returned < 0) {
      setDrawerError("Returned cash must be ₹0 or greater.");
      return;
    }
    const updated = await mutateSelectedAdvance(
      {
        action: "SETTLE",
        returnedAmount: returned,
        notes: settleNotes.trim(),
      },
      `Float settled with ${formatInr(returned)} returned.`
    );
    if (updated) {
      setShowSettleForm(false);
    }
  }

  async function handleReopenFloat() {
    const updated = await mutateSelectedAdvance(
      { action: "REOPEN" },
      "Float reopened for further daily spend logging."
    );
    if (updated) {
      const bal = computeAdvanceBalance(updated);
      setSettleReturned(String(bal.balanceInHand));
    }
  }

  const selectedBalance = useMemo(
    () => (selectedAdvance ? computeAdvanceBalance(selectedAdvance) : null),
    [selectedAdvance]
  );

  const selectedSpendItems = useMemo(
    () =>
      selectedAdvance ? parseSpendItems(selectedAdvance.spentItemsJson) : [],
    [selectedAdvance]
  );

  const groupedSpendDays = useMemo(
    () => groupSpendItemsByDate(selectedSpendItems),
    [selectedSpendItems]
  );

  const selectedTopUps = useMemo(
    () => (selectedAdvance ? parseTopUps(selectedAdvance.topUpsJson) : []),
    [selectedAdvance]
  );

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Expense &amp; Petty Cash Manager
            </h2>
            <InfoTooltip content="Record direct Cash, UPI, Card, and Bank Transfer payouts or give petty cash floats to staff (like Office Boy) and track every daily item spent, shop/vendor, top-ups, and remaining cash in hand." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Track direct payouts and staff petty cash floats with daily itemized
            spends, top-ups, and settlement balances
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-ro-keep="true"
            onClick={() => exportExpensesToCsv(expenses)}
            disabled={expenses.length === 0}
            className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Export CSV</span>
          </button>

          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => openNewAdvance(false)}
                className="h-8 px-3.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs cursor-pointer"
              >
                <Coins className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>+ Give Petty Cash / Advance</span>
              </button>

              <button
                type="button"
                onClick={() => openNewExpense()}
                className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>+ Add Expense</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-400">
            <span>Total Spend</span>
            <Wallet className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatInr(summary.total)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Direct: {formatInr(summary.directTotal)} • Petty Used:{" "}
            {formatInr(summary.totalAdvanceSpent)}
          </div>
        </div>

        <div className="bg-gradient-to-br from-amber-50/80 to-white p-4 rounded-2xl border border-amber-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-amber-800">
            <span>Petty Cash in Hand</span>
            <Coins className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-900 mt-1.5 tabular-nums">
            {formatInr(summary.totalCashInHand)}
          </div>
          <div className="text-[11px] text-amber-800/80 mt-0.5 tabular-nums">
            {summary.openAdvancesCount} open{" "}
            {summary.openAdvancesCount === 1 ? "float" : "floats"} • Given{" "}
            {formatInr(summary.totalAdvanceGiven)} / Used{" "}
            {formatInr(summary.totalAdvanceSpent)}
          </div>
          {summary.totalOverspentDue > 0 && (
            <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-bold tabular-nums">
              <AlertTriangle className="w-2.5 h-2.5" />
              Overspent Due: {formatInr(summary.totalOverspentDue)}
            </div>
          )}
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-emerald-700/80">
            <span>Cash Spend</span>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
            {formatInr(summary.cashTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {summary.countByMode.CASH} cash{" "}
            {summary.countByMode.CASH === 1 ? "entry" : "entries"}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-violet-700/80">
            <span>UPI Spend</span>
            <Smartphone className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-2xl font-bold text-violet-700 mt-1.5 tabular-nums">
            {formatInr(summary.upiTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {summary.countByMode.UPI} UPI{" "}
            {summary.countByMode.UPI === 1 ? "entry" : "entries"}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-sky-700/80">
            <span>Card &amp; Bank</span>
            <CreditCard className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-sky-700 mt-1.5 tabular-nums">
            {formatInr(summary.cardTotal)}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">
              {summary.countByMode.CARD} card
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold tabular-nums">
              <Landmark className="w-2.5 h-2.5" />
              Bank: {formatInr(summary.bankTotal)} ({summary.countByMode.BANK_TRANSFER})
            </span>
          </div>
        </div>
      </div>

      {/* Quick-Entry Preset Chips */}
      {canWrite && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 mr-1 whitespace-nowrap">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>Quick Entry:</span>
          </div>
          <button
            type="button"
            onClick={() => openNewAdvance(true)}
            className="h-8 px-3 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>Office Boy Daily Float (₹500)</span>
          </button>
          {EXPENSE_QUICK_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => openNewExpense(tpl)}
              className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <PaymentModeIcon mode={tpl.paymentMode} className="w-3.5 h-3.5 shrink-0" />
              <span>{tpl.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Feedback Banners */}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-emerald-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            className="text-rose-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Petty Cash / Staff Advances Cards Strip */}
      {advanceExpenses.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Petty Cash &amp; Staff Advances
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold tabular-nums">
                {advanceExpenses.length}
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              Click any card&apos;s Daily Ledger to log milk, tea, shop spends, or
              top-ups
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {advanceExpenses.map((adv) => {
              const bal = computeAdvanceBalance(adv);
              const status = normalizeExpenseStatus(adv.status, "OPEN");
              const statusStyle = STATUS_BADGE_STYLES[status];
              const spendItems = parseSpendItems(adv.spentItemsJson);
              const recentItems = spendItems.slice(-3).reverse();
              const isOverspent = bal.overspentAmount > 0;
              const progressWidth = Math.min(100, Math.max(0, bal.utilizationPercent));

              return (
                <div
                  key={adv.id}
                  className={`bg-white rounded-2xl border p-4 shadow-2xs flex flex-col justify-between gap-3.5 transition ${
                    status === "OPEN"
                      ? isOverspent
                        ? "border-rose-300 ring-1 ring-rose-100"
                        : "border-amber-200/90"
                      : "border-slate-200/80 opacity-90"
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {adv.paidTo}
                          {adv.recipientRole ? ` (${adv.recipientRole})` : ""}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusStyle}`}
                        >
                          <StatusIcon status={status} className="w-2.5 h-2.5" />
                          <span>{getExpenseStatusLabel(status)}</span>
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-700 mt-0.5">
                        {adv.title} —{" "}
                        <span className="font-normal text-slate-500">
                          {adv.purpose}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Issued {formatDate(adv.date, adv.date)} •{" "}
                        {getPaymentModeLabel(adv.paymentMode)}
                        {bal.topUpTotal > 0 &&
                          ` • Includes ${formatInr(bal.topUpTotal)} top-ups`}
                      </div>
                    </div>

                    {isOverspent ? (
                      <div className="shrink-0 text-right px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200">
                        <div className="text-[10px] font-bold uppercase text-rose-700">
                          Overspent — Due to Staff
                        </div>
                        <div className="text-sm font-bold text-rose-800 tabular-nums">
                          {formatInr(bal.overspentAmount)}
                        </div>
                      </div>
                    ) : (
                      <div className="shrink-0 text-right px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200">
                        <div className="text-[10px] font-bold uppercase text-emerald-700">
                          Remaining in Hand
                        </div>
                        <div className="text-sm font-bold text-emerald-800 tabular-nums">
                          {formatInr(bal.balanceInHand)}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Balance Bar & Numbers */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-3 tabular-nums">
                        <span className="text-slate-600">
                          Given:{" "}
                          <strong className="text-slate-900">
                            {formatInr(bal.totalGiven)}
                          </strong>
                        </span>
                        <span className="text-slate-600">
                          Used:{" "}
                          <strong className="text-indigo-700">
                            {formatInr(bal.totalSpent)}
                          </strong>{" "}
                          <span className="text-[11px] text-slate-400">
                            ({bal.spendCount}{" "}
                            {bal.spendCount === 1 ? "item" : "items"})
                          </span>
                        </span>
                        {status === "SETTLED" && bal.returnedAmount > 0 && (
                          <span className="text-teal-700 font-semibold">
                            Returned: {formatInr(bal.returnedAmount)}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                        {bal.utilizationPercent}% used
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isOverspent
                            ? "bg-rose-500"
                            : bal.utilizationPercent >= 85
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                        }`}
                        style={{ width: `${progressWidth}%` }}
                      />
                    </div>
                  </div>

                  {/* Preview of latest daily items */}
                  {recentItems.length > 0 ? (
                    <div className="bg-slate-50/80 rounded-xl border border-slate-100 p-2.5 space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Latest Daily Spends
                      </div>
                      <div className="space-y-1">
                        {recentItems.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 truncate text-slate-700">
                              <span className="text-slate-400 mr-1.5">
                                {formatDate(item.date, item.date)}
                              </span>
                              <span className="font-semibold text-slate-800">
                                {item.item}
                              </span>
                              <span className="text-slate-400">
                                {" "}
                                @ {item.where}
                              </span>
                            </div>
                            <span className="font-bold text-slate-900 tabular-nums shrink-0">
                              {formatInr(item.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-50/70 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400">
                      No daily spends logged on this float yet.
                    </div>
                  )}

                  {/* Card 1-Click Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          onClick={() => openAdvanceLedger(adv, "spend")}
                          className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>+ Log Daily Spend</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openAdvanceLedger(adv, "topup")}
                          className="h-8 px-3 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Coins className="w-3.5 h-3.5 shrink-0" />
                          <span>+ Top-Up Cash</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      data-ro-keep="true"
                      onClick={() => openAdvanceLedger(adv, "spend")}
                      className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Open Daily Ledger</span>
                    </button>

                    {canWrite && status === "OPEN" && (
                      <button
                        type="button"
                        onClick={() => openAdvanceLedger(adv, "settle")}
                        className="ml-auto h-8 px-3 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Settle</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, paid to, role, purpose, daily items, shops, ref, bill #..."
              className="w-full h-8 pl-9 pr-3.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as "ALL" | ExpenseCategory)
              }
              aria-label="Filter by category"
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "ALL" | ExpenseStatus)
              }
              aria-label="Filter by status"
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
            >
              <option value="ALL">All Statuses</option>
              {EXPENSE_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>

            <div className="relative flex items-center shrink-0">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                aria-label="Filter by month"
                className="h-8 pl-8 pr-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                data-ro-keep="true"
                onClick={clearAllFilters}
                className="h-8 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Entry Type & Payment Mode Filter Pills */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          {/* Entry Type Filter Pill Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 whitespace-nowrap">
              Type:
            </span>
            {(
              [
                { value: "ALL", label: "All Entries" },
                { value: "ADVANCE", label: "Petty Cash & Advances" },
                { value: "DIRECT", label: "Direct Expenses" },
              ] as const
            ).map((opt) => {
              const active = entryTypeFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setEntryTypeFilter(opt.value)}
                  className={`h-8 px-3 rounded-full text-xs font-semibold border inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                    active
                      ? opt.value === "ADVANCE"
                        ? "bg-amber-600 text-white border-amber-600"
                        : "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Payment Mode Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 whitespace-nowrap">
              Mode:
            </span>
            <button
              type="button"
              data-ro-keep="true"
              onClick={() => setModeFilter("ALL")}
              className={`h-8 px-3 rounded-full text-xs font-semibold border inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                modeFilter === "ALL"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-100 text-slate-600 border-transparent hover:bg-slate-200"
              }`}
            >
              All Modes
            </button>
            {EXPENSE_PAYMENT_MODES.map((m) => {
              const active = modeFilter === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setModeFilter(active ? "ALL" : m.value)}
                  className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border whitespace-nowrap shrink-0 transition cursor-pointer ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <PaymentModeIcon mode={m.value} className="w-3.5 h-3.5 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unified Expense & Petty Cash Ledger Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Loading expense &amp; petty cash ledger...
          </div>
        ) : expenses.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <IndianRupee className="w-9 h-9 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">
              {hasActiveFilters
                ? "No entries match your filters"
                : "No expenses or petty cash floats recorded yet"}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {hasActiveFilters
                ? "Clear or adjust your search, entry type, payment mode, category, or month filters."
                : "Use Quick Entry presets, + Give Petty Cash / Advance, or + Add Expense to log payouts and daily staff floats."}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                data-ro-keep="true"
                onClick={clearAllFilters}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Clear Filters
              </button>
            ) : (
              canWrite && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openNewAdvance(true)}
                    className="px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold cursor-pointer"
                  >
                    + Give Office Boy Float (₹500)
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewExpense()}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                  >
                    + Record First Expense
                  </button>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Title &amp; Category</th>
                  <th className="py-3.5 px-4">Paid To &amp; Role</th>
                  <th className="py-3.5 px-4">Why / Purpose</th>
                  <th className="py-3.5 px-4">Payment Mode &amp; Ref</th>
                  <th className="py-3.5 px-4 text-right">Amount / Float Balance</th>
                  <th className="py-3.5 px-4">Status</th>
                  {showActionsColumn && (
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {expenses.map((exp) => {
                  const entryType = normalizeExpenseEntryType(
                    exp.entryType,
                    "DIRECT"
                  );
                  const isAdvance = entryType === "ADVANCE";
                  const advBal = isAdvance ? computeAdvanceBalance(exp) : null;
                  const mode = normalizePaymentMode(exp.paymentMode);
                  const modeStyle = MODE_BADGE_STYLES[mode];
                  const cat = normalizeExpenseCategory(exp.category, "MISC");
                  const catStyle =
                    CATEGORY_BADGE_STYLES[cat] || CATEGORY_BADGE_STYLES.MISC;
                  const status = normalizeExpenseStatus(
                    exp.status,
                    isAdvance ? "OPEN" : "RECORDED"
                  );
                  const statusStyle = STATUS_BADGE_STYLES[status];

                  return (
                    <tr
                      key={exp.id}
                      className={`hover:bg-slate-50/60 transition align-top ${
                        isAdvance ? "bg-amber-50/20" : ""
                      }`}
                    >
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-600 whitespace-nowrap">
                        <div>{formatDate(exp.date, exp.date)}</div>
                        {exp.billNumber && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                            <Receipt className="w-2.5 h-2.5" />
                            <span>{exp.billNumber}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 min-w-[190px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isAdvance && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold tracking-wide whitespace-nowrap">
                              PETTY CASH
                            </span>
                          )}
                          <span className="font-semibold text-slate-900">
                            {exp.title}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border mt-1 whitespace-nowrap ${catStyle}`}
                        >
                          {getExpenseCategoryLabel(cat)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 min-w-[150px]">
                        <div className="font-semibold text-slate-800">
                          {exp.paidTo}
                        </div>
                        {exp.recipientRole && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold mt-1 whitespace-nowrap">
                            {exp.recipientRole}
                          </span>
                        )}
                        {exp.paidBy && (
                          <div className="text-[11px] text-slate-400 mt-1">
                            {isAdvance ? "Given by" : "Paid by"}: {exp.paidBy}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 min-w-[220px] max-w-xs">
                        <div className="text-xs text-slate-700 leading-relaxed">
                          {exp.purpose}
                        </div>
                        {isAdvance && advBal && (
                          <div className="text-[11px] font-semibold text-indigo-700 mt-1">
                            {advBal.spendCount} daily{" "}
                            {advBal.spendCount === 1 ? "item" : "items"} logged
                          </div>
                        )}
                        {exp.notes && (
                          <div className="text-[11px] text-slate-400 mt-1 italic">
                            Note: {exp.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${modeStyle.badge}`}
                        >
                          <PaymentModeIcon
                            mode={mode}
                            className={`w-3.5 h-3.5 ${modeStyle.iconBg}`}
                          />
                          <span>{modeStyle.label}</span>
                        </span>
                        {exp.paymentRef && (
                          <div className="text-[11px] font-mono text-slate-500 mt-1">
                            Ref: {exp.paymentRef}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {isAdvance && advBal ? (
                          <div className="inline-flex flex-col items-end gap-1">
                            <div className="flex items-center gap-1 text-[11px] font-bold tabular-nums">
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                                Given {formatInr(advBal.totalGiven)}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Used {formatInr(advBal.totalSpent)}
                              </span>
                            </div>
                            {advBal.overspentAmount > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-bold tabular-nums">
                                Due to Staff: {formatInr(advBal.overspentAmount)}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold tabular-nums">
                                Remaining: {formatInr(advBal.balanceInHand)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="font-bold text-slate-900 tabular-nums text-base">
                            {formatInr(exp.amount)}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {canWrite ? (
                          <button
                            type="button"
                            onClick={() => handleCycleStatus(exp)}
                            disabled={updatingId === exp.id}
                            title={`Click to advance status (${getExpenseStatusLabel(
                              status
                            )} → ${getExpenseStatusLabel(
                              getNextExpenseStatus(status, entryType)
                            )})`}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition hover:opacity-80 disabled:opacity-50 cursor-pointer ${statusStyle}`}
                          >
                            <StatusIcon status={status} />
                            <span>{getExpenseStatusLabel(status)}</span>
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusStyle}`}
                          >
                            <StatusIcon status={status} />
                            <span>{getExpenseStatusLabel(status)}</span>
                          </span>
                        )}
                      </td>

                      {showActionsColumn && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isAdvance && (
                              <button
                                type="button"
                                data-ro-keep="true"
                                onClick={() => openAdvanceLedger(exp, "spend")}
                                className="h-7 px-2.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer mr-1"
                              >
                                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                <span>Daily Ledger</span>
                              </button>
                            )}
                            {canWrite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditExpense(exp)}
                                  title={
                                    isAdvance
                                      ? "Edit Float Details"
                                      : "Edit Expense"
                                  }
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteExpense(exp)}
                                  title={
                                    isAdvance
                                      ? "Delete Petty Cash Float"
                                      : "Delete Expense"
                                  }
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Expense or Petty Cash Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingExpense
                    ? form.entryType === "ADVANCE"
                      ? "Edit Petty Cash / Staff Advance"
                      : "Edit Expense Entry"
                    : form.entryType === "ADVANCE"
                    ? "Give Petty Cash / Staff Advance"
                    : "Record New Direct Expense"}
                </h3>
                <p className="text-xs text-slate-500">
                  {form.entryType === "ADVANCE"
                    ? "Hand over an advance cash/UPI float to staff and track daily itemized spends against it"
                    : "Capture payment mode, recipient & role, and why the payout was given"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveExpense}
              className="p-6 space-y-4 overflow-y-auto"
            >
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {formError}
                </div>
              )}

              {/* Entry Type Selector */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Entry Type *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {EXPENSE_ENTRY_TYPES.map((t) => {
                    const selected = form.entryType === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            entryType: t.value,
                            status:
                              t.value === "ADVANCE"
                                ? prev.status === "RECORDED" ||
                                  prev.status === "APPROVED" ||
                                  prev.status === "REIMBURSED"
                                  ? "OPEN"
                                  : prev.status
                                : prev.status === "OPEN" ||
                                  prev.status === "SETTLED"
                                ? "RECORDED"
                                : prev.status,
                          }))
                        }
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          selected
                            ? t.value === "ADVANCE"
                              ? "border-amber-600 bg-amber-600 text-white shadow-xs"
                              : "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {t.value === "ADVANCE" ? (
                          <Coins className="w-4 h-4" />
                        ) : (
                          <Receipt className="w-4 h-4" />
                        )}
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Payment Mode Quick Selector */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Payment Mode *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {EXPENSE_PAYMENT_MODES.map((m) => {
                    const selected = form.paymentMode === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, paymentMode: m.value }))
                        }
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          selected
                            ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <PaymentModeIcon mode={m.value} className="w-4 h-4" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {form.entryType === "ADVANCE"
                      ? "Float Title *"
                      : "Expense Title *"}
                  </label>
                  <input
                    required
                    type="text"
                    value={form.title}
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value })
                    }
                    placeholder={
                      form.entryType === "ADVANCE"
                        ? "e.g. Office Boy Daily Float"
                        : "e.g. Monthly Sweeper Cleaning Payment"
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Date *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category *
                  </label>
                  <select
                    required
                    value={form.category}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        category: e.target.value as ExpenseCategory,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {form.entryType === "ADVANCE"
                      ? "Paid To / Staff Name *"
                      : "Paid To (Person / Vendor Name) *"}
                  </label>
                  <input
                    required
                    type="text"
                    value={form.paidTo}
                    onChange={(e) =>
                      setForm({ ...form, paidTo: e.target.value })
                    }
                    placeholder={
                      form.entryType === "ADVANCE"
                        ? "e.g. Raju"
                        : "e.g. Ramesh Kumar / Balaji Tea Stall"
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payee Role
                  </label>
                  <select
                    value={form.roleSelect}
                    onChange={(e) =>
                      setForm({ ...form, roleSelect: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    {PAYEE_ROLE_PRESETS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                {form.roleSelect === "Other" && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Custom Payee Role
                    </label>
                    <input
                      type="text"
                      value={form.customRole}
                      onChange={(e) =>
                        setForm({ ...form, customRole: e.target.value })
                      }
                      placeholder="e.g. Carpenter, Security Guard, AC Technician"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Purpose / Why Given *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={form.purpose}
                    onChange={(e) =>
                      setForm({ ...form, purpose: e.target.value })
                    }
                    placeholder={
                      form.entryType === "ADVANCE"
                        ? "e.g. Daily Office Milk & Petty Errands"
                        : "Explain clearly why this payment was made (e.g. Weekly office sweeping & washroom cleaning charges)"
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {form.entryType === "ADVANCE"
                      ? "Initial Float Given (₹) *"
                      : "Amount (₹) *"}
                  </label>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) =>
                      setForm({ ...form, amount: e.target.value })
                    }
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Ref (UPI Txn ID / Card Last 4 / Voucher #)
                  </label>
                  <input
                    type="text"
                    value={form.paymentRef}
                    onChange={(e) =>
                      setForm({ ...form, paymentRef: e.target.value })
                    }
                    placeholder={
                      form.paymentMode === "UPI"
                        ? "e.g. UPI/432198765432"
                        : form.paymentMode === "CARD"
                        ? "e.g. VISA •••• 4821"
                        : form.paymentMode === "BANK_TRANSFER"
                        ? "e.g. NEFT-8841209"
                        : "e.g. VCH-2026-041"
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Paid By
                  </label>
                  <input
                    type="text"
                    value={form.paidBy}
                    onChange={(e) =>
                      setForm({ ...form, paidBy: e.target.value })
                    }
                    placeholder="Person who handed over / paid"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bill / Receipt #
                  </label>
                  <input
                    type="text"
                    value={form.billNumber}
                    onChange={(e) =>
                      setForm({ ...form, billNumber: e.target.value })
                    }
                    placeholder="e.g. RCPT-104"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as ExpenseStatus,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                  >
                    {EXPENSE_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) =>
                      setForm({ ...form, notes: e.target.value })
                    }
                    placeholder="Optional remarks or follow-up"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingExpense
                    ? "Update Entry"
                    : form.entryType === "ADVANCE"
                    ? "Issue Petty Cash Float"
                    : "Save Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Interactive Daily Spend Ledger Drawer */}
      {selectedAdvance && selectedBalance && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-3xl h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold">
                    PETTY CASH LEDGER
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      STATUS_BADGE_STYLES[
                        normalizeExpenseStatus(selectedAdvance.status, "OPEN")
                      ]
                    }`}
                  >
                    <StatusIcon
                      status={normalizeExpenseStatus(
                        selectedAdvance.status,
                        "OPEN"
                      )}
                    />
                    <span>
                      {getExpenseStatusLabel(
                        normalizeExpenseStatus(selectedAdvance.status, "OPEN")
                      )}
                    </span>
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  {selectedAdvance.paidTo}
                  {selectedAdvance.recipientRole
                    ? ` (${selectedAdvance.recipientRole})`
                    : ""}{" "}
                  — {selectedAdvance.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedAdvance.purpose} • Started{" "}
                  {formatDate(selectedAdvance.date, selectedAdvance.date)}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openEditExpense(selectedAdvance)}
                    title="Edit Float Details"
                    className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setSelectedAdvance(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Top Summary Strip */}
            <div className="px-6 py-3.5 bg-white border-b border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Initial Given
                </div>
                <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatInr(selectedBalance.initialGiven)}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Top-Ups
                </div>
                <div className="text-sm font-bold text-amber-800 tabular-nums mt-0.5">
                  {formatInr(selectedBalance.topUpTotal)}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Total Given
                </div>
                <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatInr(selectedBalance.totalGiven)}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80">
                <div className="text-[10px] font-bold uppercase text-indigo-700">
                  Total Used
                </div>
                <div className="text-sm font-bold text-indigo-900 tabular-nums mt-0.5">
                  {formatInr(selectedBalance.totalSpent)}
                </div>
              </div>

              {selectedBalance.overspentAmount > 0 ? (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-[10px] font-bold uppercase text-rose-700">
                    Overspent / Due
                  </div>
                  <div className="text-sm font-bold text-rose-800 tabular-nums mt-0.5">
                    {formatInr(selectedBalance.overspentAmount)}
                  </div>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">
                    Cash in Hand
                  </div>
                  <div className="text-sm font-bold text-emerald-800 tabular-nums mt-0.5">
                    {formatInr(selectedBalance.balanceInHand)}
                  </div>
                </div>
              )}
            </div>

            {normalizeExpenseStatus(selectedAdvance.status, "OPEN") ===
              "SETTLED" && (
              <div className="px-6 py-2.5 bg-teal-50 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-900">
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    <strong>Returned Cash:</strong>{" "}
                    <span className="tabular-nums font-bold">
                      {formatInr(selectedBalance.returnedAmount)}
                    </span>
                  </span>
                  {selectedAdvance.settledAt && (
                    <span>
                      <strong>Settled Date:</strong>{" "}
                      {formatDate(
                        String(selectedAdvance.settledAt).slice(0, 10),
                        String(selectedAdvance.settledAt).slice(0, 10)
                      )}
                    </span>
                  )}
                </div>
                {canWrite && (
                  <button
                    type="button"
                    disabled={drawerBusy}
                    onClick={handleReopenFloat}
                    className="px-3 py-1 rounded-lg bg-white border border-teal-300 text-teal-800 font-bold hover:bg-teal-100 cursor-pointer disabled:opacity-50"
                  >
                    Reopen Float
                  </button>
                )}
              </div>
            )}

            {/* Drawer Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {drawerNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
                  <span>{drawerNotice}</span>
                  <button
                    type="button"
                    onClick={() => setDrawerNotice("")}
                    className="underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {drawerError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between">
                  <span>{drawerError}</span>
                  <button
                    type="button"
                    onClick={() => setDrawerError("")}
                    className="underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Fast Inline "Log Daily Spend" Form */}
              {canWrite && (
                <form
                  onSubmit={handleAddSpendItem}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    drawerTab === "spend"
                      ? "bg-indigo-50/40 border-indigo-200"
                      : "bg-slate-50/70 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                      + Log Daily Spend
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      Log multiple items back-to-back
                    </span>
                  </div>

                  {/* Quick item chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DAILY_SPEND_QUICK_ITEMS.map((quickItem) => (
                      <button
                        key={quickItem}
                        type="button"
                        onClick={() =>
                          setSpendForm((prev) => ({ ...prev, item: quickItem }))
                        }
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                          spendForm.item === quickItem
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                        }`}
                      >
                        {quickItem}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Date *
                      </label>
                      <input
                        required
                        type="date"
                        value={spendForm.date}
                        onChange={(e) =>
                          setSpendForm((prev) => ({
                            ...prev,
                            date: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        What Used / Item *
                      </label>
                      <input
                        required
                        type="text"
                        value={spendForm.item}
                        onChange={(e) =>
                          setSpendForm((prev) => ({
                            ...prev,
                            item: e.target.value,
                          }))
                        }
                        placeholder="e.g. Milk 2L, Cigarettes"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Where / Shop / Vendor *
                      </label>
                      <input
                        required
                        type="text"
                        value={spendForm.where}
                        onChange={(e) =>
                          setSpendForm((prev) => ({
                            ...prev,
                            where: e.target.value,
                          }))
                        }
                        placeholder="e.g. Amul Dairy, Corner Pan Shop"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Amount (₹) *
                      </label>
                      <input
                        required
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={spendForm.amount}
                        onChange={(e) =>
                          setSpendForm((prev) => ({
                            ...prev,
                            amount: e.target.value,
                          }))
                        }
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold tabular-nums"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Mode
                      </label>
                      <select
                        value={spendForm.paymentMode}
                        onChange={(e) =>
                          setSpendForm((prev) => ({
                            ...prev,
                            paymentMode: e.target.value as ExpensePaymentMode,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                      >
                        {EXPENSE_PAYMENT_MODES.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Notes (optional)
                      </label>
                      <input
                        type="text"
                        value={spendForm.notes}
                        onChange={(e) =>
                          setSpendForm((prev) => ({
                            ...prev,
                            notes: e.target.value,
                          }))
                        }
                        placeholder="Optional detail"
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>

                    <div className="sm:col-span-2 flex items-end">
                      <button
                        type="submit"
                        disabled={drawerBusy}
                        className="w-full py-1.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Add Spend
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Day-Wise Grouped Daily Spend Breakdown */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Day-Wise Daily Spend Breakdown ({selectedSpendItems.length}{" "}
                    {selectedSpendItems.length === 1 ? "item" : "items"})
                  </h4>
                  <span className="text-xs font-bold text-slate-900 tabular-nums">
                    Total Used: {formatInr(selectedBalance.totalSpent)}
                  </span>
                </div>

                {groupedSpendDays.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                    No daily items logged yet. Use the form above to record what
                    was purchased and where.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {groupedSpendDays.map((group) => (
                      <div
                        key={group.date}
                        className="rounded-2xl border border-slate-200 overflow-hidden bg-white"
                      >
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                            <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                            <span>
                              {formatDate(group.date, group.date)} —{" "}
                              {formatInr(group.total)} across{" "}
                              {group.items.length}{" "}
                              {group.items.length === 1 ? "item" : "items"}
                            </span>
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {group.items.map((item) => {
                            const mode = normalizePaymentMode(item.paymentMode);
                            const modeStyle = MODE_BADGE_STYLES[mode];
                            const isEditing = editingSpendId === item.id;

                            if (isEditing && canWrite) {
                              return (
                                <div
                                  key={item.id}
                                  className="p-3 bg-indigo-50/40 space-y-2.5"
                                >
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                    <div className="sm:col-span-3">
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Date *
                                      </label>
                                      <input
                                        type="date"
                                        value={editSpendForm.date}
                                        onChange={(e) =>
                                          setEditSpendForm((prev) => ({
                                            ...prev,
                                            date: e.target.value,
                                          }))
                                        }
                                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                                      />
                                    </div>
                                    <div className="sm:col-span-4">
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        What Used / Item *
                                      </label>
                                      <input
                                        type="text"
                                        value={editSpendForm.item}
                                        onChange={(e) =>
                                          setEditSpendForm((prev) => ({
                                            ...prev,
                                            item: e.target.value,
                                          }))
                                        }
                                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                                      />
                                    </div>
                                    <div className="sm:col-span-3">
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Where / Shop *
                                      </label>
                                      <input
                                        type="text"
                                        value={editSpendForm.where}
                                        onChange={(e) =>
                                          setEditSpendForm((prev) => ({
                                            ...prev,
                                            where: e.target.value,
                                          }))
                                        }
                                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Amount (₹) *
                                      </label>
                                      <input
                                        type="number"
                                        min="0.01"
                                        step="0.01"
                                        value={editSpendForm.amount}
                                        onChange={(e) =>
                                          setEditSpendForm((prev) => ({
                                            ...prev,
                                            amount: e.target.value,
                                          }))
                                        }
                                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold tabular-nums"
                                      />
                                    </div>
                                    <div className="sm:col-span-4">
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Mode
                                      </label>
                                      <select
                                        value={editSpendForm.paymentMode}
                                        onChange={(e) =>
                                          setEditSpendForm((prev) => ({
                                            ...prev,
                                            paymentMode: e.target
                                              .value as ExpensePaymentMode,
                                          }))
                                        }
                                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                                      >
                                        {EXPENSE_PAYMENT_MODES.map((m) => (
                                          <option key={m.value} value={m.value}>
                                            {m.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="sm:col-span-5">
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Notes
                                      </label>
                                      <input
                                        type="text"
                                        value={editSpendForm.notes}
                                        onChange={(e) =>
                                          setEditSpendForm((prev) => ({
                                            ...prev,
                                            notes: e.target.value,
                                          }))
                                        }
                                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                                      />
                                    </div>
                                    <div className="sm:col-span-3 flex items-end justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setEditingSpendId(null)}
                                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        disabled={drawerBusy}
                                        onClick={() =>
                                          handleSaveEditSpendItem(item.id)
                                        }
                                        className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>Save</span>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={item.id}
                                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold text-slate-900">
                                      {item.item}
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                                      <Store className="w-3 h-3 text-slate-400" />
                                      <span>{item.where}</span>
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${modeStyle.badge}`}
                                    >
                                      <PaymentModeIcon
                                        mode={mode}
                                        className={`w-2.5 h-2.5 ${modeStyle.iconBg}`}
                                      />
                                      <span>{modeStyle.label}</span>
                                    </span>
                                  </div>
                                  {item.notes && (
                                    <div className="text-[11px] text-slate-400 mt-0.5 italic">
                                      {item.notes}
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-sm font-bold text-slate-900 tabular-nums">
                                    {formatInr(item.amount)}
                                  </span>
                                  {canWrite && (
                                    <div className="inline-flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() => startEditSpendItem(item)}
                                        title="Edit Spend Item"
                                        className="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleDeleteSpendItem(item)
                                        }
                                        title="Delete Spend Item"
                                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top-Up Cash / Handovers Section */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-600" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Cash Handovers &amp; Top-Ups ({1 + selectedTopUps.length})
                    </h4>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => setShowTopUpForm((prev) => !prev)}
                      className="px-3 py-1 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Add Top-Up</span>
                    </button>
                  )}
                </div>

                {canWrite && showTopUpForm && (
                  <form
                    onSubmit={handleAddTopUp}
                    className="p-4 bg-amber-50/50 border-b border-amber-200 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Date *
                        </label>
                        <input
                          required
                          type="date"
                          value={topUpForm.date}
                          onChange={(e) =>
                            setTopUpForm((prev) => ({
                              ...prev,
                              date: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Amount (₹) *
                        </label>
                        <input
                          required
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={topUpForm.amount}
                          onChange={(e) =>
                            setTopUpForm((prev) => ({
                              ...prev,
                              amount: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold tabular-nums"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Mode
                        </label>
                        <select
                          value={topUpForm.paymentMode}
                          onChange={(e) =>
                            setTopUpForm((prev) => ({
                              ...prev,
                              paymentMode: e.target.value as ExpensePaymentMode,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                        >
                          {EXPENSE_PAYMENT_MODES.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Ref (optional)
                        </label>
                        <input
                          type="text"
                          value={topUpForm.paymentRef}
                          onChange={(e) =>
                            setTopUpForm((prev) => ({
                              ...prev,
                              paymentRef: e.target.value,
                            }))
                          }
                          placeholder="UPI / Voucher #"
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                        />
                      </div>

                      <div className="sm:col-span-9">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Notes (optional)
                        </label>
                        <input
                          type="text"
                          value={topUpForm.notes}
                          onChange={(e) =>
                            setTopUpForm((prev) => ({
                              ...prev,
                              notes: e.target.value,
                            }))
                          }
                          placeholder="e.g. Afternoon replenishment for extra milk & snacks"
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3 flex items-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowTopUpForm(false)}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={drawerBusy}
                          className="flex-1 py-1.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          Give Top-Up
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                <div className="divide-y divide-slate-100">
                  {/* Initial handover */}
                  <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">
                        {formatDate(selectedAdvance.date, selectedAdvance.date)}{" "}
                        — Initial Float Handover
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {getPaymentModeLabel(selectedAdvance.paymentMode)}
                        {selectedAdvance.paymentRef
                          ? ` • Ref: ${selectedAdvance.paymentRef}`
                          : ""}
                        {selectedAdvance.paidBy
                          ? ` • Given by ${selectedAdvance.paidBy}`
                          : ""}
                      </div>
                    </div>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatInr(selectedBalance.initialGiven)}
                    </span>
                  </div>

                  {/* Subsequent top-ups */}
                  {selectedTopUps.map((t) => {
                    const tMode = normalizePaymentMode(t.paymentMode);
                    const tModeStyle = MODE_BADGE_STYLES[tMode];
                    return (
                      <div
                        key={t.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-800">
                              {formatDate(t.date, t.date)} — Cash Top-Up
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${tModeStyle.badge}`}
                            >
                              {tModeStyle.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {t.paymentRef ? `Ref: ${t.paymentRef}` : "No ref"}
                            {t.addedBy ? ` • By ${t.addedBy}` : ""}
                            {t.notes ? ` • ${t.notes}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-amber-800 tabular-nums">
                            +{formatInr(t.amount)}
                          </span>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTopUp(t.id, t.amount)}
                              title="Delete Top-Up"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Settle / Reopen Controls */}
              {canWrite && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  {normalizeExpenseStatus(selectedAdvance.status, "OPEN") ===
                  "OPEN" ? (
                    <>
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Settle Float
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Record unused cash returned by {selectedAdvance.paidTo}{" "}
                            and close this float
                          </p>
                        </div>
                        {!showSettleForm && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettleReturned(
                                String(selectedBalance.balanceInHand)
                              );
                              setShowSettleForm(true);
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Settle Float</span>
                          </button>
                        )}
                      </div>

                      {showSettleForm && (
                        <form
                          onSubmit={handleSettleFloat}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-200"
                        >
                          <div className="sm:col-span-4">
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Returned Cash (₹) *
                            </label>
                            <input
                              required
                              type="number"
                              min="0"
                              step="0.01"
                              value={settleReturned}
                              onChange={(e) => setSettleReturned(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold tabular-nums"
                            />
                          </div>

                          <div className="sm:col-span-5">
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Settlement Note
                            </label>
                            <input
                              type="text"
                              value={settleNotes}
                              onChange={(e) => setSettleNotes(e.target.value)}
                              placeholder="e.g. Cash verified and returned at EOD"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>

                          <div className="sm:col-span-3 flex items-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowSettleForm(false)}
                              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={drawerBusy}
                              className="flex-1 py-1.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Confirm Settle
                            </button>
                          </div>
                        </form>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-teal-800">
                          Float Settled
                        </h4>
                        <p className="text-[11px] text-slate-600">
                          Need to log another item or adjust returned cash? Reopen
                          this float anytime.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={drawerBusy}
                        onClick={handleReopenFloat}
                        className="px-3.5 py-1.5 rounded-xl border border-teal-300 bg-white hover:bg-teal-50 text-teal-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reopen Float</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
