export type AssetCondition =
  | "NEW"
  | "WORKING"
  | "USED"
  | "NEEDS_REPAIR"
  | "NOT_WORKING"
  | "RETIRED";

export type AssetAcquisitionMode = "PURCHASED" | "ASSIGNED";

export type AssetHistoryEventType =
  | "PURCHASED"
  | "ASSIGNED"
  | "RETURNED"
  | "REPAIR"
  | "CONDITION_CHANGE";

export interface AssetHistoryEntry {
  id: string;
  type: AssetHistoryEventType;
  date: string; // YYYY-MM-DD
  title: string;
  employeeId?: string;
  employeeName?: string;
  vendorName?: string;
  billNumber?: string;
  cost?: number | null;
  conditionFrom?: AssetCondition;
  conditionTo?: AssetCondition;
  billFileName?: string;
  billMimeType?: string;
  billFileDataUrl?: string;
  notes?: string;
  createdAt: string;
}

export interface AssetHistoryStats {
  assignedCount: number;
  repairCount: number;
  totalRepairCost: number;
  purchasedDate: string;
  lastAssignedDate: string;
}

export interface AssetConditionMeta {
  value: AssetCondition;
  label: string;
  badgeClass: string;
  dotClass: string;
}

export interface AssetMetaData {
  condition: AssetCondition;
  acquisitionMode: AssetAcquisitionMode;
  purchaseDate: string;
  assignedDate: string;
  assetTag: string;
  serialNumber: string;
  assetCategory: string;
  vendorName: string;
  billNumber: string;
  billFileName: string;
  billMimeType: string;
  billFileDataUrl: string;
  notes: string;
  history: AssetHistoryEntry[];
}

export const ASSET_CONDITIONS: AssetConditionMeta[] = [
  {
    value: "NEW",
    label: "Brand New",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  {
    value: "WORKING",
    label: "Working / Good",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    dotClass: "bg-sky-500",
  },
  {
    value: "USED",
    label: "Used / Fair",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-500",
  },
  {
    value: "NEEDS_REPAIR",
    label: "Needs Repair",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  {
    value: "NOT_WORKING",
    label: "Not Working",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
  {
    value: "RETIRED",
    label: "Retired / Scrap",
    badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-200",
    dotClass: "bg-zinc-400",
  },
];

export const ASSET_CATEGORIES: string[] = [
  "Laptops & Workstations",
  "Monitors & Displays",
  "Mobiles & Tablets",
  "Accessories, Peripherals & Office",
  "Networking & Server",
  "Furniture & Fixtures",
];

const DEFAULT_CONDITION_META: AssetConditionMeta = ASSET_CONDITIONS[1];

const VALID_CONDITIONS = new Set<string>(ASSET_CONDITIONS.map((c) => c.value));

const VALID_HISTORY_TYPES = new Set<string>([
  "PURCHASED",
  "ASSIGNED",
  "RETURNED",
  "REPAIR",
  "CONDITION_CHANGE",
]);

function cleanStr(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function defaultHistoryTitle(type: AssetHistoryEventType): string {
  switch (type) {
    case "PURCHASED":
      return "Asset Purchased";
    case "ASSIGNED":
      return "Assigned to Employee";
    case "RETURNED":
      return "Returned to Stock";
    case "REPAIR":
      return "Repair / Maintenance";
    case "CONDITION_CHANGE":
      return "Condition Updated";
  }
}

function generateHistoryId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `hist-${crypto.randomUUID()}`;
  }
  return `hist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeHistoryEntry(
  raw: unknown,
  fallbackId?: string
): AssetHistoryEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const item = raw as Record<string, unknown>;
  const rawType = cleanStr(item.type).toUpperCase();
  if (!VALID_HISTORY_TYPES.has(rawType)) {
    return null;
  }

  const type = rawType as AssetHistoryEventType;
  const id = cleanStr(item.id) || fallbackId || generateHistoryId();
  const date = cleanStr(item.date);
  const title = cleanStr(item.title) || defaultHistoryTitle(type);
  const createdAt =
    cleanStr(item.createdAt) || (date ? `${date}T00:00:00.000Z` : "");

  const entry: AssetHistoryEntry = {
    id,
    type,
    date,
    title,
    createdAt,
  };

  const employeeId = cleanStr(item.employeeId);
  if (employeeId) entry.employeeId = employeeId;

  const employeeName = cleanStr(item.employeeName);
  if (employeeName) entry.employeeName = employeeName;

  const vendorName = cleanStr(item.vendorName);
  if (vendorName) entry.vendorName = vendorName;

  const billNumber = cleanStr(item.billNumber);
  if (billNumber) entry.billNumber = billNumber;

  if (item.cost === null) {
    entry.cost = null;
  } else if (typeof item.cost === "number" && Number.isFinite(item.cost)) {
    entry.cost = item.cost;
  } else if (typeof item.cost === "string" && item.cost.trim() !== "") {
    const parsedCost = Number(item.cost.trim());
    if (Number.isFinite(parsedCost)) {
      entry.cost = parsedCost;
    }
  }

  const rawCondFrom = cleanStr(item.conditionFrom).toUpperCase();
  if (VALID_CONDITIONS.has(rawCondFrom)) {
    entry.conditionFrom = rawCondFrom as AssetCondition;
  }

  const rawCondTo = cleanStr(item.conditionTo).toUpperCase();
  if (VALID_CONDITIONS.has(rawCondTo)) {
    entry.conditionTo = rawCondTo as AssetCondition;
  }

  const billFileName = cleanStr(item.billFileName);
  if (billFileName) entry.billFileName = billFileName;

  const billMimeType = cleanStr(item.billMimeType);
  if (billMimeType) entry.billMimeType = billMimeType;

  const billFileDataUrl = cleanStr(item.billFileDataUrl);
  if (billFileDataUrl) entry.billFileDataUrl = billFileDataUrl;

  const notes = cleanStr(item.notes);
  if (notes) entry.notes = notes;

  return entry;
}

function sortHistoryNewestFirst(
  entries: AssetHistoryEntry[]
): AssetHistoryEntry[] {
  return [...entries].sort((a, b) => {
    const dateCmp = (b.date || "").localeCompare(a.date || "");
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });
}

function sanitizeAssetHistory(rawHistory: unknown): AssetHistoryEntry[] {
  if (!Array.isArray(rawHistory)) return [];
  const sanitized: AssetHistoryEntry[] = [];
  for (let i = 0; i < rawHistory.length; i++) {
    const entry = sanitizeHistoryEntry(rawHistory[i], `hist-${i + 1}`);
    if (entry) {
      sanitized.push(entry);
    }
  }
  return sortHistoryNewestFirst(sanitized);
}

export function getAssetConditionMeta(
  condition?: string | null
): AssetConditionMeta {
  const normalized = cleanStr(condition).toUpperCase();
  return (
    ASSET_CONDITIONS.find((item) => item.value === normalized) ??
    DEFAULT_CONDITION_META
  );
}

export function inferAssetCategory(
  title: string,
  subtitle?: string | null,
  explicitCategory?: string | null
): string {
  const explicit = cleanStr(explicitCategory);
  if (explicit) return explicit;

  const s = `${title || ""} ${subtitle || ""}`.toLowerCase();

  if (
    s.includes("macbook") ||
    s.includes("laptop") ||
    s.includes("thinkpad") ||
    s.includes("workstation") ||
    s.includes("desktop") ||
    s.includes("imac") ||
    s.includes("dell") ||
    s.includes("lenovo") ||
    s.includes("hp elite")
  ) {
    return "Laptops & Workstations";
  }

  if (
    s.includes("monitor") ||
    s.includes("display") ||
    s.includes("screen") ||
    s.includes("projector")
  ) {
    return "Monitors & Displays";
  }

  if (
    s.includes("iphone") ||
    s.includes("ipad") ||
    s.includes("phone") ||
    s.includes("tablet") ||
    s.includes("mobile") ||
    s.includes("android")
  ) {
    return "Mobiles & Tablets";
  }

  if (
    s.includes("router") ||
    s.includes("switch") ||
    s.includes("server") ||
    s.includes("firewall") ||
    s.includes("nas") ||
    s.includes("wifi") ||
    s.includes("access point") ||
    s.includes("network") ||
    s.includes("modem")
  ) {
    return "Networking & Server";
  }

  if (
    s.includes("chair") ||
    s.includes("desk") ||
    s.includes("table") ||
    s.includes("cabinet") ||
    s.includes("sofa") ||
    s.includes("cupboard") ||
    s.includes("furniture") ||
    s.includes("locker") ||
    s.includes("fixture")
  ) {
    return "Furniture & Fixtures";
  }

  return "Accessories, Peripherals & Office";
}

export function parseAssetMeta(record: {
  meta?: Record<string, unknown> | null;
  metaJson?: string | null;
  status?: string | null;
  date?: string | null;
  title?: string | null;
  subtitle?: string | null;
}): AssetMetaData {
  let parsedFromJson: Record<string, unknown> = {};
  if (typeof record.metaJson === "string" && record.metaJson.trim()) {
    try {
      const candidate = JSON.parse(record.metaJson);
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
        parsedFromJson = candidate as Record<string, unknown>;
      }
    } catch {
      parsedFromJson = {};
    }
  }

  const raw: Record<string, unknown> = {
    ...parsedFromJson,
    ...(record.meta && typeof record.meta === "object" && !Array.isArray(record.meta)
      ? record.meta
      : {}),
  };

  const statusUpper = cleanStr(record.status).toUpperCase();
  const rawCondition = cleanStr(raw.condition).toUpperCase();
  const condition: AssetCondition = VALID_CONDITIONS.has(rawCondition)
    ? (rawCondition as AssetCondition)
    : "WORKING";

  const rawMode = cleanStr(raw.acquisitionMode).toUpperCase();
  const acquisitionMode: AssetAcquisitionMode =
    rawMode === "ASSIGNED" || rawMode === "PURCHASED"
      ? (rawMode as AssetAcquisitionMode)
      : statusUpper === "ALLOCATED"
      ? "ASSIGNED"
      : "PURCHASED";

  const fallbackDate = cleanStr(record.date);
  const purchaseDate =
    cleanStr(raw.purchaseDate) ||
    (acquisitionMode === "PURCHASED" ? fallbackDate : "");
  const assignedDate =
    cleanStr(raw.assignedDate) ||
    (acquisitionMode === "ASSIGNED" ? fallbackDate : "");

  const vendorName = cleanStr(raw.vendorName) || cleanStr(raw.vendor);
  const billNumber = cleanStr(raw.billNumber) || cleanStr(raw.invoiceNumber);
  const billFileName = cleanStr(raw.billFileName);
  const billMimeType = cleanStr(raw.billMimeType);
  const billFileDataUrl = cleanStr(raw.billFileDataUrl);

  let history = sanitizeAssetHistory(raw.history);
  if (history.length === 0) {
    const synthesized: AssetHistoryEntry[] = [];
    if (purchaseDate) {
      const purchaseEntry: AssetHistoryEntry = {
        id: "legacy-purchase",
        type: "PURCHASED",
        date: purchaseDate,
        title: "Asset Purchased",
        createdAt: `${purchaseDate}T00:00:00.000Z`,
      };
      if (vendorName) purchaseEntry.vendorName = vendorName;
      if (billNumber) purchaseEntry.billNumber = billNumber;
      if (billFileName) purchaseEntry.billFileName = billFileName;
      if (billMimeType) purchaseEntry.billMimeType = billMimeType;
      if (billFileDataUrl) purchaseEntry.billFileDataUrl = billFileDataUrl;
      synthesized.push(purchaseEntry);
    }
    if (acquisitionMode === "ASSIGNED" && assignedDate) {
      synthesized.push({
        id: "legacy-assigned",
        type: "ASSIGNED",
        date: assignedDate,
        title: "Assigned to Employee",
        notes: "Initial assignment record",
        createdAt: `${assignedDate}T00:00:01.000Z`,
      });
    }
    history = sortHistoryNewestFirst(synthesized);
  }

  return {
    condition,
    acquisitionMode,
    purchaseDate,
    assignedDate,
    assetTag: cleanStr(raw.assetTag) || cleanStr(raw.tag),
    serialNumber: cleanStr(raw.serialNumber) || cleanStr(raw.serial),
    assetCategory: inferAssetCategory(
      record.title || "",
      record.subtitle,
      cleanStr(raw.assetCategory) || cleanStr(raw.category)
    ),
    vendorName,
    billNumber,
    billFileName,
    billMimeType,
    billFileDataUrl,
    notes: cleanStr(raw.notes),
    history,
  };
}

export function buildAssetMeta(input: Partial<AssetMetaData>): AssetMetaData {
  const condition = getAssetConditionMeta(input.condition).value;
  const acquisitionMode: AssetAcquisitionMode =
    input.acquisitionMode === "ASSIGNED" ? "ASSIGNED" : "PURCHASED";

  return {
    condition,
    acquisitionMode,
    purchaseDate: cleanStr(input.purchaseDate),
    assignedDate: cleanStr(input.assignedDate),
    assetTag: cleanStr(input.assetTag),
    serialNumber: cleanStr(input.serialNumber),
    assetCategory: cleanStr(input.assetCategory),
    vendorName: cleanStr(input.vendorName),
    billNumber: cleanStr(input.billNumber),
    billFileName: cleanStr(input.billFileName),
    billMimeType: cleanStr(input.billMimeType),
    billFileDataUrl: cleanStr(input.billFileDataUrl),
    notes: cleanStr(input.notes),
    history: sanitizeAssetHistory(input.history),
  };
}

export function computeAssetHistoryStats(
  meta: AssetMetaData
): AssetHistoryStats {
  const history = Array.isArray(meta.history) ? meta.history : [];

  let assignedCount = 0;
  let repairCount = 0;
  let totalRepairCost = 0;
  const purchaseDates: string[] = [];
  const assignedDates: string[] = [];

  for (const entry of history) {
    if (entry.type === "ASSIGNED") {
      assignedCount += 1;
      if (entry.date) assignedDates.push(entry.date);
    } else if (entry.type === "REPAIR") {
      repairCount += 1;
      totalRepairCost += Number(entry.cost) || 0;
    } else if (entry.type === "PURCHASED") {
      if (entry.date) purchaseDates.push(entry.date);
    }
  }

  purchaseDates.sort((a, b) => a.localeCompare(b));
  assignedDates.sort((a, b) => b.localeCompare(a));

  return {
    assignedCount,
    repairCount,
    totalRepairCost,
    purchasedDate: purchaseDates[0] || cleanStr(meta.purchaseDate),
    lastAssignedDate: assignedDates[0] || cleanStr(meta.assignedDate),
  };
}

export function appendAssetHistoryEntry(
  existing: AssetHistoryEntry[],
  entry: Omit<AssetHistoryEntry, "id" | "createdAt">
): AssetHistoryEntry[] {
  const sanitizedNew = sanitizeHistoryEntry({
    ...entry,
    id: generateHistoryId(),
    createdAt: new Date().toISOString(),
  });
  const base = sanitizeAssetHistory(existing);
  if (!sanitizedNew) return base;
  return sortHistoryNewestFirst([sanitizedNew, ...base]);
}
