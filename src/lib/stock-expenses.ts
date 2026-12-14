import { downloadCsvFile } from "@/lib/csv-utils";

export const EXPENSE_ENTRY_TYPES = [
  { value: "DIRECT", label: "Direct Expense" },
  { value: "ADVANCE", label: "Petty Cash / Advance" },
] as const;

export type ExpenseEntryType = "DIRECT" | "ADVANCE";

export const EXPENSE_ENTRY_TYPE_LABELS: Record<ExpenseEntryType, string> = {
  DIRECT: "Direct Expense",
  ADVANCE: "Petty Cash / Advance",
};

export const EXPENSE_PAYMENT_MODES = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "CARD", label: "Card" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
] as const;

export type ExpensePaymentMode = (typeof EXPENSE_PAYMENT_MODES)[number]["value"];

export const EXPENSE_PAYMENT_MODE_LABELS: Record<ExpensePaymentMode, string> = {
  CASH: "Cash",
  UPI: "UPI",
  CARD: "Card",
  BANK_TRANSFER: "Bank Transfer",
};

export const EXPENSE_CATEGORIES = [
  { value: "HOUSEKEEPING", label: "Housekeeping & Sweeper" },
  { value: "PANTRY", label: "Pantry & Refreshments" },
  { value: "STATIONERY", label: "Stationery & Supplies" },
  { value: "MAINTENANCE", label: "Repairs & Maintenance" },
  { value: "CONVEYANCE", label: "Conveyance & Delivery" },
  { value: "UTILITIES", label: "Utilities & Bills" },
  { value: "PRINTING", label: "Printing & Courier" },
  { value: "MISC", label: "Miscellaneous" },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["value"];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  HOUSEKEEPING: "Housekeeping & Sweeper",
  PANTRY: "Pantry & Refreshments",
  STATIONERY: "Stationery & Supplies",
  MAINTENANCE: "Repairs & Maintenance",
  CONVEYANCE: "Conveyance & Delivery",
  UTILITIES: "Utilities & Bills",
  PRINTING: "Printing & Courier",
  MISC: "Miscellaneous",
};

export const EXPENSE_STATUSES = [
  { value: "RECORDED", label: "Recorded" },
  { value: "APPROVED", label: "Approved" },
  { value: "REIMBURSED", label: "Reimbursed" },
  { value: "OPEN", label: "Open" },
  { value: "SETTLED", label: "Settled" },
] as const;

export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number]["value"];

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  RECORDED: "Recorded",
  APPROVED: "Approved",
  REIMBURSED: "Reimbursed",
  OPEN: "Open",
  SETTLED: "Settled",
};

export const PAYEE_ROLE_PRESETS = [
  "Sweeper",
  "Cleaner",
  "Office Boy",
  "Electrician",
  "Plumber",
  "Delivery Partner",
  "Local Vendor",
  "Staff",
  "Other",
] as const;

export type PayeeRolePreset = (typeof PAYEE_ROLE_PRESETS)[number];

export const DAILY_SPEND_QUICK_ITEMS = [
  "Milk",
  "Tea / Coffee",
  "Sugar & Biscuits",
  "Cigarettes / Misc",
  "Drinking Water Jar",
  "Cleaning Supplies",
  "Auto / Local Conveyance",
  "Courier / Photocopy",
] as const;

export interface ExpenseQuickTemplate {
  id: string;
  label: string;
  title: string;
  category: ExpenseCategory;
  paymentMode: ExpensePaymentMode;
  recipientRole: string;
  purpose: string;
}

export const EXPENSE_QUICK_TEMPLATES: ExpenseQuickTemplate[] = [
  {
    id: "sweeper-payment",
    label: "Sweeper Payment",
    title: "Sweeper Cleaning & Floor Sanitation",
    category: "HOUSEKEEPING",
    paymentMode: "CASH",
    recipientRole: "Sweeper",
    purpose: "Daily office sweeping, mopping, and washroom cleaning payment",
  },
  {
    id: "tea-pantry",
    label: "Tea & Pantry",
    title: "Office Tea, Milk & Pantry Supplies",
    category: "PANTRY",
    paymentMode: "UPI",
    recipientRole: "Local Vendor",
    purpose: "Tea, coffee, milk, sugar, and daily pantry refreshments",
  },
  {
    id: "stationery",
    label: "Stationery",
    title: "Desk Stationery & Register Purchase",
    category: "STATIONERY",
    paymentMode: "CARD",
    recipientRole: "Local Vendor",
    purpose: "Pens, sticky notes, folders, and urgent stationery replenishment",
  },
  {
    id: "courier-delivery",
    label: "Courier / Delivery",
    title: "Dispatch Courier & Local Delivery",
    category: "PRINTING",
    paymentMode: "UPI",
    recipientRole: "Delivery Partner",
    purpose: "Urgent document courier or local parcel delivery charges",
  },
  {
    id: "maintenance-repair",
    label: "Maintenance / Repair",
    title: "Electrical & Office Fixture Repair",
    category: "MAINTENANCE",
    paymentMode: "CASH",
    recipientRole: "Electrician",
    purpose: "On-site electrical, plumbing, or office fixture repair work",
  },
];

export interface ExpenseSpendItem {
  id: string;
  date: string;
  item: string;
  where: string;
  amount: number;
  paymentMode: ExpensePaymentMode;
  notes?: string;
  createdAt?: string;
}

export interface ExpenseTopUpItem {
  id: string;
  date: string;
  amount: number;
  paymentMode: ExpensePaymentMode;
  paymentRef?: string;
  notes?: string;
  addedBy?: string;
  createdAt?: string;
}

export interface AdvanceBalanceMetrics {
  initialGiven: number;
  topUpTotal: number;
  totalGiven: number;
  totalSpent: number;
  returnedAmount: number;
  balanceInHand: number;
  overspentAmount: number;
  spendCount: number;
  utilizationPercent: number;
}

export interface StockExpenseRecord {
  id: string;
  organizationId: string | null;
  entryType: string;
  date: string;
  title: string;
  category: string;
  paidTo: string;
  recipientRole: string | null;
  purpose: string;
  amount: number;
  paymentMode: string;
  paymentRef: string | null;
  paidBy: string | null;
  billNumber: string | null;
  notes: string | null;
  status: string;
  spentItemsJson: string;
  topUpsJson: string;
  returnedAmount: number;
  settledAt: string | Date | null;
  createdByEmail: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface ExpenseSummary {
  total: number;
  directTotal: number;
  cashTotal: number;
  upiTotal: number;
  cardTotal: number;
  bankTotal: number;
  totalCount: number;
  countByMode: Record<ExpensePaymentMode, number>;
  openAdvancesCount: number;
  totalAdvanceGiven: number;
  totalAdvanceSpent: number;
  totalCashInHand: number;
  totalOverspentDue: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isValidExpenseEntryType(val: unknown): val is ExpenseEntryType {
  const s = String(val || "").trim().toUpperCase();
  return s === "DIRECT" || s === "ADVANCE";
}

export function normalizeExpenseEntryType(
  val: unknown,
  fallback: ExpenseEntryType = "DIRECT"
): ExpenseEntryType {
  const s = String(val || "").trim().toUpperCase();
  if (s === "DIRECT" || s === "ADVANCE") {
    return s;
  }
  return fallback;
}

export function isValidPaymentMode(val: unknown): val is ExpensePaymentMode {
  const s = String(val || "").trim().toUpperCase();
  return s === "CASH" || s === "UPI" || s === "CARD" || s === "BANK_TRANSFER";
}

export function normalizePaymentMode(
  val: unknown,
  fallback: ExpensePaymentMode = "CASH"
): ExpensePaymentMode {
  const s = String(val || "").trim().toUpperCase();
  if (s === "CASH" || s === "UPI" || s === "CARD" || s === "BANK_TRANSFER") {
    return s;
  }
  return fallback;
}

export function normalizeExpenseCategory(
  val: unknown,
  fallback: ExpenseCategory = "HOUSEKEEPING"
): ExpenseCategory {
  const s = String(val || "").trim().toUpperCase();
  if (s in EXPENSE_CATEGORY_LABELS) {
    return s as ExpenseCategory;
  }
  return fallback;
}

export function isValidExpenseStatus(val: unknown): val is ExpenseStatus {
  const s = String(val || "").trim().toUpperCase();
  return (
    s === "RECORDED" ||
    s === "APPROVED" ||
    s === "REIMBURSED" ||
    s === "OPEN" ||
    s === "SETTLED"
  );
}

export function normalizeExpenseStatus(
  val: unknown,
  fallback: ExpenseStatus = "RECORDED"
): ExpenseStatus {
  const s = String(val || "").trim().toUpperCase();
  if (
    s === "RECORDED" ||
    s === "APPROVED" ||
    s === "REIMBURSED" ||
    s === "OPEN" ||
    s === "SETTLED"
  ) {
    return s;
  }
  return fallback;
}

export function getNextExpenseStatus(
  current: string,
  entryType?: string
): ExpenseStatus {
  const normalized = normalizeExpenseStatus(
    current,
    normalizeExpenseEntryType(entryType) === "ADVANCE" ? "OPEN" : "RECORDED"
  );
  if (
    normalized === "OPEN" ||
    normalized === "SETTLED" ||
    normalizeExpenseEntryType(entryType) === "ADVANCE"
  ) {
    return normalized === "OPEN" ? "SETTLED" : "OPEN";
  }
  if (normalized === "RECORDED") return "APPROVED";
  if (normalized === "APPROVED") return "REIMBURSED";
  return "RECORDED";
}

export function getPaymentModeLabel(mode: string): string {
  return (
    EXPENSE_PAYMENT_MODE_LABELS[normalizePaymentMode(mode)] || String(mode || "Cash")
  );
}

export function getExpenseCategoryLabel(category: string): string {
  return (
    EXPENSE_CATEGORY_LABELS[normalizeExpenseCategory(category, "MISC")] ||
    String(category || "Miscellaneous")
  );
}

export function getExpenseStatusLabel(status: string): string {
  return (
    EXPENSE_STATUS_LABELS[normalizeExpenseStatus(status)] ||
    String(status || "Recorded")
  );
}

export function parseSpendItems(raw?: string | null): ExpenseSpendItem[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const items: ExpenseSpendItem[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const entry = parsed[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const item = String(obj.item || "").trim();
    const where = String(obj.where || "").trim();
    const date = String(obj.date || "").trim();
    const amount = Number(obj.amount);
    if (!item || !Number.isFinite(amount) || amount <= 0) continue;

    const normalized: ExpenseSpendItem = {
      id: String(obj.id || `spend-${i + 1}`),
      date: /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? date
        : new Date().toISOString().slice(0, 10),
      item,
      where: where || "Local Shop",
      amount: round2(amount),
      paymentMode: normalizePaymentMode(obj.paymentMode, "CASH"),
    };
    if (obj.notes && String(obj.notes).trim()) {
      normalized.notes = String(obj.notes).trim();
    }
    if (obj.createdAt && String(obj.createdAt).trim()) {
      normalized.createdAt = String(obj.createdAt).trim();
    }
    items.push(normalized);
  }
  return items;
}

export function parseTopUps(raw?: string | null): ExpenseTopUpItem[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const items: ExpenseTopUpItem[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const entry = parsed[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const date = String(obj.date || "").trim();
    const amount = Number(obj.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const normalized: ExpenseTopUpItem = {
      id: String(obj.id || `topup-${i + 1}`),
      date: /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? date
        : new Date().toISOString().slice(0, 10),
      amount: round2(amount),
      paymentMode: normalizePaymentMode(obj.paymentMode, "CASH"),
    };
    if (obj.paymentRef && String(obj.paymentRef).trim()) {
      normalized.paymentRef = String(obj.paymentRef).trim();
    }
    if (obj.notes && String(obj.notes).trim()) {
      normalized.notes = String(obj.notes).trim();
    }
    if (obj.addedBy && String(obj.addedBy).trim()) {
      normalized.addedBy = String(obj.addedBy).trim();
    }
    if (obj.createdAt && String(obj.createdAt).trim()) {
      normalized.createdAt = String(obj.createdAt).trim();
    }
    items.push(normalized);
  }
  return items;
}

export function computeAdvanceBalance(
  expense: Pick<
    StockExpenseRecord,
    "amount" | "spentItemsJson" | "topUpsJson" | "returnedAmount"
  >
): AdvanceBalanceMetrics {
  const initialGiven = round2(Math.max(0, Number(expense.amount) || 0));
  const topUps = parseTopUps(expense.topUpsJson);
  const topUpTotal = round2(
    topUps.reduce(
      (sum, t) =>
        sum + (Number.isFinite(Number(t.amount)) ? Math.max(0, Number(t.amount)) : 0),
      0
    )
  );
  const totalGiven = round2(initialGiven + topUpTotal);
  const spendItems = parseSpendItems(expense.spentItemsJson);
  const totalSpent = round2(
    spendItems.reduce(
      (sum, s) =>
        sum + (Number.isFinite(Number(s.amount)) ? Math.max(0, Number(s.amount)) : 0),
      0
    )
  );
  const returnedAmount = round2(
    Math.max(0, Number(expense.returnedAmount) || 0)
  );
  const balanceInHand = round2(
    Math.max(0, totalGiven - totalSpent - returnedAmount)
  );
  const overspentAmount = round2(Math.max(0, totalSpent - totalGiven));
  const spendCount = spendItems.length;
  const utilizationPercent =
    totalGiven > 0
      ? round2((totalSpent / totalGiven) * 100)
      : totalSpent > 0
        ? 100
        : 0;

  return {
    initialGiven,
    topUpTotal,
    totalGiven,
    totalSpent,
    returnedAmount,
    balanceInHand,
    overspentAmount,
    spendCount,
    utilizationPercent,
  };
}

export function groupSpendItemsByDate(
  items: ExpenseSpendItem[]
): Array<{ date: string; total: number; items: ExpenseSpendItem[] }> {
  const groups = new Map<string, ExpenseSpendItem[]>();
  for (const item of items) {
    const key = item.date || "Unknown";
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, dayItems]) => ({
      date,
      total: round2(dayItems.reduce((sum, item) => sum + item.amount, 0)),
      items: dayItems,
    }));
}

export function computeExpenseSummary(
  expenses: Array<
    Pick<StockExpenseRecord, "amount" | "paymentMode"> &
      Partial<
        Pick<
          StockExpenseRecord,
          | "entryType"
          | "status"
          | "spentItemsJson"
          | "topUpsJson"
          | "returnedAmount"
        >
      >
  >
): ExpenseSummary {
  let total = 0;
  let directTotal = 0;
  let cashTotal = 0;
  let upiTotal = 0;
  let cardTotal = 0;
  let bankTotal = 0;
  let openAdvancesCount = 0;
  let totalAdvanceGiven = 0;
  let totalAdvanceSpent = 0;
  let totalCashInHand = 0;
  let totalOverspentDue = 0;
  const countByMode: Record<ExpensePaymentMode, number> = {
    CASH: 0,
    UPI: 0,
    CARD: 0,
    BANK_TRANSFER: 0,
  };

  for (const exp of expenses) {
    const entryType = normalizeExpenseEntryType(exp.entryType, "DIRECT");
    const mode = normalizePaymentMode(exp.paymentMode);
    countByMode[mode] += 1;

    if (entryType === "ADVANCE") {
      const bal = computeAdvanceBalance({
        amount: exp.amount,
        spentItemsJson: exp.spentItemsJson ?? "[]",
        topUpsJson: exp.topUpsJson ?? "[]",
        returnedAmount: exp.returnedAmount ?? 0,
      });
      const status = normalizeExpenseStatus(exp.status, "OPEN");
      if (status === "OPEN") {
        openAdvancesCount += 1;
        totalCashInHand += bal.balanceInHand;
        totalOverspentDue += bal.overspentAmount;
      }
      totalAdvanceGiven += bal.totalGiven;
      totalAdvanceSpent += bal.totalSpent;

      const spendItems = parseSpendItems(exp.spentItemsJson);
      for (const item of spendItems) {
        const itemMode = normalizePaymentMode(item.paymentMode, mode);
        total += item.amount;
        if (itemMode === "CASH") cashTotal += item.amount;
        else if (itemMode === "UPI") upiTotal += item.amount;
        else if (itemMode === "CARD") cardTotal += item.amount;
        else if (itemMode === "BANK_TRANSFER") bankTotal += item.amount;
      }
    } else {
      const amt = Number.isFinite(Number(exp.amount)) ? Number(exp.amount) : 0;
      directTotal += amt;
      total += amt;
      if (mode === "CASH") cashTotal += amt;
      else if (mode === "UPI") upiTotal += amt;
      else if (mode === "CARD") cardTotal += amt;
      else if (mode === "BANK_TRANSFER") bankTotal += amt;
    }
  }

  return {
    total: round2(total),
    directTotal: round2(directTotal),
    cashTotal: round2(cashTotal),
    upiTotal: round2(upiTotal),
    cardTotal: round2(cardTotal),
    bankTotal: round2(bankTotal),
    totalCount: expenses.length,
    countByMode,
    openAdvancesCount,
    totalAdvanceGiven: round2(totalAdvanceGiven),
    totalAdvanceSpent: round2(totalAdvanceSpent),
    totalCashInHand: round2(totalCashInHand),
    totalOverspentDue: round2(totalOverspentDue),
  };
}

export function getScopedExpenseWhere(
  activeOrg: { id: string; isDefault?: boolean } | null
) {
  if (!activeOrg) return {};
  if (activeOrg.isDefault) {
    return {
      OR: [{ organizationId: activeOrg.id }, { organizationId: null }],
    };
  }
  return { organizationId: activeOrg.id };
}

export function isExpenseOrgMatch(
  recordOrgId: string | null | undefined,
  activeOrg: { id: string; isDefault?: boolean } | null
): boolean {
  if (!activeOrg) return true;
  if (activeOrg.isDefault) {
    return !recordOrgId || recordOrgId === activeOrg.id;
  }
  return recordOrgId === activeOrg.id;
}

export const STOCK_EXPENSE_CSV_HEADERS = [
  "Date",
  "Entry Type",
  "Title",
  "Category",
  "Paid To",
  "Payee Role",
  "Why / Purpose",
  "What Used",
  "Where / Shop",
  "Payment Mode",
  "Payment Ref",
  "Amount (INR)",
  "Total Given (INR)",
  "Total Spent (INR)",
  "Balance in Hand (INR)",
  "Returned (INR)",
  "Paid By",
  "Bill / Receipt #",
  "Status",
  "Notes",
];

export function exportExpensesToCsv(
  expenses: StockExpenseRecord[],
  fileName?: string
): void {
  const rows: Array<Array<string | number>> = [];

  for (const e of expenses) {
    const entryType = normalizeExpenseEntryType(e.entryType, "DIRECT");
    if (entryType === "ADVANCE") {
      const bal = computeAdvanceBalance(e);
      rows.push([
        e.date,
        "ADVANCE (FLOAT)",
        e.title,
        getExpenseCategoryLabel(e.category),
        e.paidTo,
        e.recipientRole || "",
        e.purpose,
        "",
        "",
        getPaymentModeLabel(e.paymentMode),
        e.paymentRef || "",
        bal.totalGiven.toFixed(2),
        bal.totalGiven.toFixed(2),
        bal.totalSpent.toFixed(2),
        bal.balanceInHand.toFixed(2),
        bal.returnedAmount.toFixed(2),
        e.paidBy || "",
        e.billNumber || "",
        getExpenseStatusLabel(e.status),
        e.notes || "",
      ]);

      const spendItems = parseSpendItems(e.spentItemsJson);
      for (const item of spendItems) {
        rows.push([
          item.date,
          "ADVANCE_SPEND",
          e.title,
          getExpenseCategoryLabel(e.category),
          e.paidTo,
          e.recipientRole || "",
          e.purpose,
          item.item,
          item.where,
          getPaymentModeLabel(item.paymentMode),
          "",
          item.amount.toFixed(2),
          "",
          "",
          "",
          "",
          e.paidTo,
          "",
          getExpenseStatusLabel(e.status),
          item.notes || "",
        ]);
      }
    } else {
      rows.push([
        e.date,
        "DIRECT",
        e.title,
        getExpenseCategoryLabel(e.category),
        e.paidTo,
        e.recipientRole || "",
        e.purpose,
        "",
        "",
        getPaymentModeLabel(e.paymentMode),
        e.paymentRef || "",
        Number(e.amount || 0).toFixed(2),
        "",
        "",
        "",
        "",
        e.paidBy || "",
        e.billNumber || "",
        getExpenseStatusLabel(e.status),
        e.notes || "",
      ]);
    }
  }

  downloadCsvFile(
    fileName || `stock-expenses-${new Date().toISOString().slice(0, 10)}.csv`,
    STOCK_EXPENSE_CSV_HEADERS,
    rows
  );
}
