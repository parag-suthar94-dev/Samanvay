export type LogoPosition = "LEFT" | "CENTER" | "RIGHT" | "HIDDEN";
export type LogoSize = "SM" | "MD" | "LG";
export type PayslipLogoSource = "ORGANIZATION" | "CUSTOM";
export type PayslipTaglineSource = "ORGANIZATION" | "CUSTOM";
export type SidebarTitleSource = "BRAND_NAME" | "COMPANY_NAME" | "BOTH";
export type FaviconSource = "LOGO" | "CUSTOM";
export type HeaderStyle = "CLASSIC_SPLIT" | "CENTERED_FORMAL" | "COMPACT_BANNER";
export type AccentTheme = "SLATE" | "INDIGO" | "EMERALD" | "MINIMAL_BW" | "CUSTOM";
export type CustomColorMode = "SOLID" | "DUAL_TONE" | "GRADIENT";
export type EarningsLayout = "SIDE_BY_SIDE" | "STACKED";
export type WatermarkSource = "COMPANY_LOGO" | "PAYSLIP_LOGO" | "CUSTOM_IMAGE";
export type WatermarkSize = "SM" | "MD" | "LG";

export type PayslipTitleDisplayMode =
  | "PREFIX_AND_MONTH"
  | "MONTH_YEAR_ONLY"
  | "PREFIX_ONLY"
  | "CUSTOM_PATTERN"
  | "HIDDEN";

export type PayslipMonthFormat =
  | "LONG_YYYY"
  | "SHORT_YYYY"
  | "LONG_YY"
  | "SHORT_YY"
  | "MM_YYYY_SLASH"
  | "MM_YY_SLASH"
  | "MM_YYYY_DASH"
  | "MONTH_ONLY";

export type PayslipTitlePosition =
  | "HEADER_DEFAULT"
  | "ABOVE_HEADER"
  | "BELOW_HEADER"
  | "ABOVE_EARNINGS";

export type PayslipBoxAlign = "AUTO" | "LEFT" | "CENTER" | "RIGHT";

export type PayslipTitleVisualStyle =
  | "BADGE"
  | "OUTLINE_BADGE"
  | "FULL_BAR"
  | "UNDERLINED"
  | "PLAIN_TEXT";

export type PayslipTextCase = "UPPERCASE" | "AS_TYPED" | "TITLE_CASE";

export interface PayslipTitleConfig {
  displayMode: PayslipTitleDisplayMode;
  prefixText: string;
  separator: string;
  suffixText: string;
  monthFormat: PayslipMonthFormat;
  customPattern: string;
  position: PayslipTitlePosition;
  align: PayslipBoxAlign;
  visualStyle: PayslipTitleVisualStyle;
  textCase: PayslipTextCase;
  fontSizePx: number;
  bold: boolean;
  letterSpacingEm: number;
  wordSpacingPx: number;
  paddingX: number;
  paddingY: number;
  marginTopPx: number;
  marginBottomPx: number;
  customTextColor: string;
  customBgColor: string;
}

export type PayslipRefFormulaPreset =
  | "EMPCODE_MM_YY"
  | "EMPCODE_DASH_MMYY"
  | "PREFIX_EMPCODE_MMYY"
  | "EMPCODE_YYYY_MM"
  | "CUSTOM_PATTERN";

export type PayslipRefEmpCodeMode =
  | "EXACT"
  | "NUMERIC_NO_ZERO"
  | "DIGITS_KEEP_ZERO";

export type PayslipRefMonthSource =
  | "SALARY_MONTH"
  | "NEXT_MONTH_PAYOUT"
  | "ACTUAL_PAID_DATE";

export type PayslipRefPosition =
  | "BELOW_TITLE"
  | "ABOVE_TITLE"
  | "TOP_BAR"
  | "BELOW_HEADER_BAR"
  | "EMPLOYEE_GRID"
  | "FOOTER";

export type PayslipRefVisualStyle =
  | "SUBTLE_TEXT"
  | "PILL_BADGE"
  | "ACCENT_TAG"
  | "BOXED";

export interface PayslipRefConfig {
  enabled: boolean;
  label: string;
  labelSeparator: string;
  formulaPreset: PayslipRefFormulaPreset;
  refPrefix: string;
  customPattern: string;
  empCodeMode: PayslipRefEmpCodeMode;
  monthSource: PayslipRefMonthSource;
  position: PayslipRefPosition;
  align: PayslipBoxAlign;
  visualStyle: PayslipRefVisualStyle;
  fontFamily: "MONO" | "SANS";
  fontSizePx: number;
  bold: boolean;
  letterSpacingEm: number;
  marginTopPx: number;
  marginBottomPx: number;
  customColor: string;
}

export type TextColorMode =
  | "DEFAULT"
  | "SINGLE"
  | "BY_WORD"
  | "BY_LENGTH"
  | "GRADIENT";

export type WordColorStrategy = "SPLIT" | "ALTERNATE" | "CUSTOM_WORDS";

export interface TextColorConfig {
  mode: TextColorMode;
  colors: string[];
  wordStrategy: WordColorStrategy;
  wordCounts: number[];
  customWordColorIndices: number[];
  lengthPercentages: number[];
  gradientAngle: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export const DEFAULT_BRAND_NAME_COLOR: TextColorConfig = {
  mode: "DEFAULT",
  colors: ["#181240", "#1CA39E"],
  wordStrategy: "SPLIT",
  wordCounts: [1],
  customWordColorIndices: [],
  lengthPercentages: [50, 50],
  gradientAngle: 90,
  bold: true,
  italic: false,
  underline: false,
};

export const DEFAULT_COMPANY_NAME_COLOR: TextColorConfig = {
  mode: "DEFAULT",
  colors: ["#181240", "#2573B8"],
  wordStrategy: "SPLIT",
  wordCounts: [1],
  customWordColorIndices: [],
  lengthPercentages: [50, 50],
  gradientAngle: 90,
  bold: true,
  italic: false,
  underline: false,
};

export const DEFAULT_TAGLINE_COLOR: TextColorConfig = {
  mode: "DEFAULT",
  colors: ["#1CA39E", "#2573B8"],
  wordStrategy: "SPLIT",
  wordCounts: [2],
  customWordColorIndices: [],
  lengthPercentages: [50, 50],
  gradientAngle: 90,
  bold: false,
  italic: false,
  underline: false,
};

export interface PayslipFieldVisibility {
  companyTagline: boolean;
  companyAddress: boolean;
  companyContact: boolean;
  companyTaxId: boolean;
  statusBadge: boolean;
  deductionRule: boolean;
  refNumber: boolean;

  empCode: boolean;
  department: boolean;
  designation: boolean;
  joinDate: boolean;
  paidDate: boolean;
  workLocation: boolean;
  panNumber: boolean;
  bankAccount: boolean;
  ifscCode: boolean;

  attendanceSummary: boolean;
  monthDays: boolean;
  workDays: boolean;
  presentDays: boolean;
  freeLeaveDays: boolean;
  paidLeaveDays: boolean;
  lopDays: boolean;

  basicSalary: boolean;
  hra: boolean;
  specialAllowance: boolean;
  bonus: boolean;
  showZeroRows: boolean;

  lopDeduction: boolean;
  pfDeduction: boolean;
  ptDeduction: boolean;
  tdsDeduction: boolean;
  otherDeduction: boolean;

  netInWords: boolean;
  employeeSignature: boolean;
  authorizedSignature: boolean;
  footerNote: boolean;
}

export interface PayslipConfig {
  logoSource: PayslipLogoSource;
  customLogoUrl: string | null;
  logoPosition: LogoPosition;
  logoSize: LogoSize;
  taglineSource: PayslipTaglineSource;
  customTagline: string;
  sidebarTitleSource: SidebarTitleSource;
  showSidebarTagline: boolean;
  faviconSource: FaviconSource;
  customFaviconUrl: string | null;
  brandNameColor: TextColorConfig;
  companyNameColor: TextColorConfig;
  taglineColor: TextColorConfig;
  headerStyle: HeaderStyle;
  accentTheme: AccentTheme;

  // Custom Color / Dual-Tone / Multi-Stop Gradient
  customColorMode: CustomColorMode;
  customPrimaryColor: string;
  customSecondaryColor: string;
  customTertiaryColor: string;
  useThirdColorStop: boolean;
  gradientAngle: number;

  // Watermark Background Image
  showWatermark: boolean;
  watermarkSource: WatermarkSource;
  watermarkImageUrl: string | null;
  watermarkOpacity: number;
  watermarkSize: WatermarkSize;
  watermarkRotation: number;

  employeeGridCols: 2 | 4;
  earningsLayout: EarningsLayout;
  payslipTitle: string;
  titleConfig: PayslipTitleConfig;
  refConfig: PayslipRefConfig;
  currencySymbol: string;
  footerNoteText: string;
  fields: PayslipFieldVisibility;
}

export const DEFAULT_PAYSLIP_TITLE_CONFIG: PayslipTitleConfig = {
  displayMode: "PREFIX_AND_MONTH",
  prefixText: "Salary Slip",
  separator: " — ",
  suffixText: "",
  monthFormat: "LONG_YYYY",
  customPattern: "{prefix} — {month_full} {yyyy}",
  position: "HEADER_DEFAULT",
  align: "AUTO",
  visualStyle: "BADGE",
  textCase: "UPPERCASE",
  fontSizePx: 12,
  bold: true,
  letterSpacingEm: 0.05,
  wordSpacingPx: 0,
  paddingX: 14,
  paddingY: 4,
  marginTopPx: 0,
  marginBottomPx: 0,
  customTextColor: "",
  customBgColor: "",
};

export const DEFAULT_PAYSLIP_REF_CONFIG: PayslipRefConfig = {
  enabled: true,
  label: "Ref No:",
  labelSeparator: " ",
  formulaPreset: "EMPCODE_MM_YY",
  refPrefix: "",
  customPattern: "{emp_code}{mm}{yy}",
  empCodeMode: "EXACT",
  monthSource: "SALARY_MONTH",
  position: "BELOW_TITLE",
  align: "AUTO",
  visualStyle: "SUBTLE_TEXT",
  fontFamily: "MONO",
  fontSizePx: 11,
  bold: true,
  letterSpacingEm: 0.03,
  marginTopPx: 4,
  marginBottomPx: 0,
  customColor: "",
};

export const DEFAULT_PAYSLIP_CONFIG: PayslipConfig = {
  logoSource: "ORGANIZATION",
  customLogoUrl: null,
  logoPosition: "LEFT",
  logoSize: "MD",
  taglineSource: "ORGANIZATION",
  customTagline: "",
  sidebarTitleSource: "BRAND_NAME",
  showSidebarTagline: true,
  faviconSource: "LOGO",
  customFaviconUrl: null,
  brandNameColor: DEFAULT_BRAND_NAME_COLOR,
  companyNameColor: DEFAULT_COMPANY_NAME_COLOR,
  taglineColor: DEFAULT_TAGLINE_COLOR,
  headerStyle: "CLASSIC_SPLIT",
  accentTheme: "SLATE",

  customColorMode: "GRADIENT",
  customPrimaryColor: "#1e1b4b",
  customSecondaryColor: "#4f46e5",
  customTertiaryColor: "#0d9488",
  useThirdColorStop: false,
  gradientAngle: 135,

  showWatermark: false,
  watermarkSource: "COMPANY_LOGO",
  watermarkImageUrl: null,
  watermarkOpacity: 0.07,
  watermarkSize: "MD",
  watermarkRotation: -20,

  employeeGridCols: 4,
  earningsLayout: "SIDE_BY_SIDE",
  payslipTitle: "Salary Slip",
  titleConfig: DEFAULT_PAYSLIP_TITLE_CONFIG,
  refConfig: DEFAULT_PAYSLIP_REF_CONFIG,
  currencySymbol: "₹",
  footerNoteText:
    "This is a computer-generated salary slip and does not require a physical seal.",
  fields: {
    companyTagline: true,
    companyAddress: true,
    companyContact: true,
    companyTaxId: true,
    statusBadge: true,
    deductionRule: true,
    refNumber: true,

    empCode: true,
    department: true,
    designation: true,
    joinDate: true,
    paidDate: true,
    workLocation: false,
    panNumber: true,
    bankAccount: true,
    ifscCode: true,

    attendanceSummary: true,
    monthDays: true,
    workDays: true,
    presentDays: true,
    freeLeaveDays: true,
    paidLeaveDays: true,
    lopDays: true,

    basicSalary: true,
    hra: true,
    specialAllowance: true,
    bonus: true,
    showZeroRows: false,

    lopDeduction: true,
    pfDeduction: true,
    ptDeduction: true,
    tdsDeduction: true,
    otherDeduction: true,

    netInWords: true,
    employeeSignature: true,
    authorizedSignature: true,
    footerNote: true,
  },
};

export function normalizeTextColorConfig(
  raw: unknown,
  fallback: TextColorConfig
): TextColorConfig {
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Partial<TextColorConfig>;
  const validModes: TextColorMode[] = [
    "DEFAULT",
    "SINGLE",
    "BY_WORD",
    "BY_LENGTH",
    "GRADIENT",
  ];
  const mode: TextColorMode = validModes.includes(obj.mode as TextColorMode)
    ? (obj.mode as TextColorMode)
    : fallback.mode;

  const colors =
    Array.isArray(obj.colors) && obj.colors.length > 0
      ? obj.colors.map((c) => String(c || "#0f172a"))
      : [...fallback.colors];

  const validStrategies: WordColorStrategy[] = [
    "SPLIT",
    "ALTERNATE",
    "CUSTOM_WORDS",
  ];
  const wordStrategy: WordColorStrategy = validStrategies.includes(
    obj.wordStrategy as WordColorStrategy
  )
    ? (obj.wordStrategy as WordColorStrategy)
    : fallback.wordStrategy;

  const wordCounts = Array.isArray(obj.wordCounts)
    ? obj.wordCounts.map((n) => Math.max(1, Math.round(Number(n) || 1)))
    : [...fallback.wordCounts];

  const customWordColorIndices = Array.isArray(obj.customWordColorIndices)
    ? obj.customWordColorIndices.map((n) => Math.max(0, Math.round(Number(n) || 0)))
    : [...fallback.customWordColorIndices];

  const lengthPercentages = Array.isArray(obj.lengthPercentages)
    ? obj.lengthPercentages.map((n) => Math.max(0, Math.min(100, Number(n) || 0)))
    : [...fallback.lengthPercentages];

  const gradientAngle = Number.isFinite(Number(obj.gradientAngle))
    ? Number(obj.gradientAngle)
    : fallback.gradientAngle;

  const bold =
    typeof obj.bold === "boolean" ? obj.bold : fallback.bold ?? true;
  const italic =
    typeof obj.italic === "boolean" ? obj.italic : fallback.italic ?? false;
  const underline =
    typeof obj.underline === "boolean"
      ? obj.underline
      : fallback.underline ?? false;

  return {
    mode,
    colors,
    wordStrategy,
    wordCounts,
    customWordColorIndices,
    lengthPercentages,
    gradientAngle,
    bold,
    italic,
    underline,
  };
}

function clampNum(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizePayslipTitleConfig(
  raw: unknown,
  legacyPayslipTitle?: unknown
): PayslipTitleConfig {
  const d = DEFAULT_PAYSLIP_TITLE_CONFIG;
  const obj = raw && typeof raw === "object" ? (raw as Partial<PayslipTitleConfig>) : {};
  const validDisplayModes: PayslipTitleDisplayMode[] = [
    "PREFIX_AND_MONTH",
    "MONTH_YEAR_ONLY",
    "PREFIX_ONLY",
    "CUSTOM_PATTERN",
    "HIDDEN",
  ];
  const validMonthFormats: PayslipMonthFormat[] = [
    "LONG_YYYY",
    "SHORT_YYYY",
    "LONG_YY",
    "SHORT_YY",
    "MM_YYYY_SLASH",
    "MM_YY_SLASH",
    "MM_YYYY_DASH",
    "MONTH_ONLY",
  ];
  const validPositions: PayslipTitlePosition[] = [
    "HEADER_DEFAULT",
    "ABOVE_HEADER",
    "BELOW_HEADER",
    "ABOVE_EARNINGS",
  ];
  const validAligns: PayslipBoxAlign[] = ["AUTO", "LEFT", "CENTER", "RIGHT"];
  const validVisualStyles: PayslipTitleVisualStyle[] = [
    "BADGE",
    "OUTLINE_BADGE",
    "FULL_BAR",
    "UNDERLINED",
    "PLAIN_TEXT",
  ];
  const validCases: PayslipTextCase[] = ["UPPERCASE", "AS_TYPED", "TITLE_CASE"];

  const seededPrefix =
    typeof obj.prefixText === "string"
      ? obj.prefixText
      : typeof legacyPayslipTitle === "string"
      ? legacyPayslipTitle
      : d.prefixText;

  return {
    displayMode: validDisplayModes.includes(obj.displayMode as PayslipTitleDisplayMode)
      ? (obj.displayMode as PayslipTitleDisplayMode)
      : d.displayMode,
    prefixText: seededPrefix,
    separator: typeof obj.separator === "string" ? obj.separator : d.separator,
    suffixText: typeof obj.suffixText === "string" ? obj.suffixText : d.suffixText,
    monthFormat: validMonthFormats.includes(obj.monthFormat as PayslipMonthFormat)
      ? (obj.monthFormat as PayslipMonthFormat)
      : d.monthFormat,
    customPattern:
      typeof obj.customPattern === "string" ? obj.customPattern : d.customPattern,
    position: validPositions.includes(obj.position as PayslipTitlePosition)
      ? (obj.position as PayslipTitlePosition)
      : d.position,
    align: validAligns.includes(obj.align as PayslipBoxAlign)
      ? (obj.align as PayslipBoxAlign)
      : d.align,
    visualStyle: validVisualStyles.includes(obj.visualStyle as PayslipTitleVisualStyle)
      ? (obj.visualStyle as PayslipTitleVisualStyle)
      : d.visualStyle,
    textCase: validCases.includes(obj.textCase as PayslipTextCase)
      ? (obj.textCase as PayslipTextCase)
      : d.textCase,
    fontSizePx: clampNum(obj.fontSizePx, d.fontSizePx, 10, 24),
    bold: typeof obj.bold === "boolean" ? obj.bold : d.bold,
    letterSpacingEm: clampNum(obj.letterSpacingEm, d.letterSpacingEm, 0, 0.3),
    wordSpacingPx: clampNum(obj.wordSpacingPx, d.wordSpacingPx, 0, 20),
    paddingX: clampNum(obj.paddingX, d.paddingX, 0, 36),
    paddingY: clampNum(obj.paddingY, d.paddingY, 0, 20),
    marginTopPx: clampNum(obj.marginTopPx, d.marginTopPx, 0, 40),
    marginBottomPx: clampNum(obj.marginBottomPx, d.marginBottomPx, 0, 40),
    customTextColor:
      typeof obj.customTextColor === "string" ? obj.customTextColor : "",
    customBgColor: typeof obj.customBgColor === "string" ? obj.customBgColor : "",
  };
}

export function normalizePayslipRefConfig(
  raw: unknown,
  fallbackEnabled?: unknown
): PayslipRefConfig {
  const d = DEFAULT_PAYSLIP_REF_CONFIG;
  const obj = raw && typeof raw === "object" ? (raw as Partial<PayslipRefConfig>) : {};
  const validPresets: PayslipRefFormulaPreset[] = [
    "EMPCODE_MM_YY",
    "EMPCODE_DASH_MMYY",
    "PREFIX_EMPCODE_MMYY",
    "EMPCODE_YYYY_MM",
    "CUSTOM_PATTERN",
  ];
  const validCodeModes: PayslipRefEmpCodeMode[] = [
    "EXACT",
    "NUMERIC_NO_ZERO",
    "DIGITS_KEEP_ZERO",
  ];
  const validMonthSources: PayslipRefMonthSource[] = [
    "SALARY_MONTH",
    "NEXT_MONTH_PAYOUT",
    "ACTUAL_PAID_DATE",
  ];
  const validPositions: PayslipRefPosition[] = [
    "BELOW_TITLE",
    "ABOVE_TITLE",
    "TOP_BAR",
    "BELOW_HEADER_BAR",
    "EMPLOYEE_GRID",
    "FOOTER",
  ];
  const validAligns: PayslipBoxAlign[] = ["AUTO", "LEFT", "CENTER", "RIGHT"];
  const validVisualStyles: PayslipRefVisualStyle[] = [
    "SUBTLE_TEXT",
    "PILL_BADGE",
    "ACCENT_TAG",
    "BOXED",
  ];

  const cfgEnabled =
    typeof obj.enabled === "boolean" ? obj.enabled : undefined;
  const fieldEnabled =
    typeof fallbackEnabled === "boolean" ? fallbackEnabled : undefined;
  const enabled =
    cfgEnabled !== undefined && fieldEnabled !== undefined
      ? cfgEnabled && fieldEnabled
      : cfgEnabled ?? fieldEnabled ?? d.enabled;

  return {
    enabled,
    label: typeof obj.label === "string" ? obj.label : d.label,
    labelSeparator:
      typeof obj.labelSeparator === "string"
        ? obj.labelSeparator
        : d.labelSeparator,
    formulaPreset: validPresets.includes(obj.formulaPreset as PayslipRefFormulaPreset)
      ? (obj.formulaPreset as PayslipRefFormulaPreset)
      : d.formulaPreset,
    refPrefix: typeof obj.refPrefix === "string" ? obj.refPrefix : d.refPrefix,
    customPattern:
      typeof obj.customPattern === "string" ? obj.customPattern : d.customPattern,
    empCodeMode: validCodeModes.includes(obj.empCodeMode as PayslipRefEmpCodeMode)
      ? (obj.empCodeMode as PayslipRefEmpCodeMode)
      : d.empCodeMode,
    monthSource: validMonthSources.includes(
      obj.monthSource as PayslipRefMonthSource
    )
      ? (obj.monthSource as PayslipRefMonthSource)
      : d.monthSource,
    position: validPositions.includes(obj.position as PayslipRefPosition)
      ? (obj.position as PayslipRefPosition)
      : d.position,
    align: validAligns.includes(obj.align as PayslipBoxAlign)
      ? (obj.align as PayslipBoxAlign)
      : d.align,
    visualStyle: validVisualStyles.includes(obj.visualStyle as PayslipRefVisualStyle)
      ? (obj.visualStyle as PayslipRefVisualStyle)
      : d.visualStyle,
    fontFamily: obj.fontFamily === "SANS" ? "SANS" : d.fontFamily,
    fontSizePx: clampNum(obj.fontSizePx, d.fontSizePx, 9, 18),
    bold: typeof obj.bold === "boolean" ? obj.bold : d.bold,
    letterSpacingEm: clampNum(obj.letterSpacingEm, d.letterSpacingEm, 0, 0.25),
    marginTopPx: clampNum(obj.marginTopPx, d.marginTopPx, 0, 32),
    marginBottomPx: clampNum(obj.marginBottomPx, d.marginBottomPx, 0, 32),
    customColor: typeof obj.customColor === "string" ? obj.customColor : "",
  };
}

function getMonthParts(yyyyMm: string, nextMonth = false) {
  const mMatch = String(yyyyMm || "").match(/^(\d{4})-(\d{1,2})/);
  const now = new Date();
  let y = mMatch ? Number(mMatch[1]) : now.getFullYear();
  let m = mMatch ? Number(mMatch[2]) : now.getMonth() + 1;
  if (!Number.isFinite(y) || y < 1900) y = now.getFullYear();
  if (!Number.isFinite(m) || m < 1 || m > 12) m = now.getMonth() + 1;
  if (nextMonth) {
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  const dt = new Date(Date.UTC(y, m - 1, 1));
  const monthFull = dt.toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
  const monthShort = dt.toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
  const mm = String(m).padStart(2, "0");
  const mStr = String(m);
  const yyyy = String(y);
  const yy = yyyy.slice(-2);
  return { y, m, mm, mStr, yyyy, yy, monthFull, monthShort };
}

function formatMonthByStyle(
  parts: ReturnType<typeof getMonthParts>,
  monthFormat: PayslipMonthFormat
): string {
  switch (monthFormat) {
    case "SHORT_YYYY":
      return `${parts.monthShort} ${parts.yyyy}`;
    case "LONG_YY":
      return `${parts.monthFull} ${parts.yy}`;
    case "SHORT_YY":
      return `${parts.monthShort} ${parts.yy}`;
    case "MM_YYYY_SLASH":
      return `${parts.mm}/${parts.yyyy}`;
    case "MM_YY_SLASH":
      return `${parts.mm}/${parts.yy}`;
    case "MM_YYYY_DASH":
      return `${parts.mm}-${parts.yyyy}`;
    case "MONTH_ONLY":
      return parts.monthFull;
    case "LONG_YYYY":
    default:
      return `${parts.monthFull} ${parts.yyyy}`;
  }
}

function applyTextCase(text: string, textCase: PayslipTextCase): string {
  if (textCase === "UPPERCASE") return text.toUpperCase();
  if (textCase === "TITLE_CASE") {
    return text.replace(
      /\w\S*/g,
      (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    );
  }
  return text;
}

export function formatPayslipTitleText(
  config: Pick<PayslipConfig, "payslipTitle" | "titleConfig">,
  yyyyMm: string
): string {
  const tc = config.titleConfig || DEFAULT_PAYSLIP_TITLE_CONFIG;
  if (tc.displayMode === "HIDDEN") return "";

  const parts = getMonthParts(yyyyMm, false);
  const formattedMonth = formatMonthByStyle(parts, tc.monthFormat);
  const prefix =
    typeof tc.prefixText === "string"
      ? tc.prefixText
      : config.payslipTitle || "Salary Slip";
  const sep = tc.separator ?? " — ";
  const suffix = tc.suffixText ?? "";

  let raw = "";
  if (tc.displayMode === "MONTH_YEAR_ONLY") {
    raw = `${formattedMonth}${suffix}`;
  } else if (tc.displayMode === "PREFIX_ONLY") {
    raw = `${prefix}${suffix}`;
  } else if (tc.displayMode === "CUSTOM_PATTERN") {
    const tokens: Record<string, string> = {
      "{prefix}": prefix,
      "{sep}": sep,
      "{month}": formattedMonth,
      "{month_full}": parts.monthFull,
      "{month_short}": parts.monthShort,
      "{mm}": parts.mm,
      "{m}": parts.mStr,
      "{yyyy}": parts.yyyy,
      "{yy}": parts.yy,
      "{suffix}": suffix,
    };
    raw = (tc.customPattern || "{prefix} — {month_full} {yyyy}").replace(
      /\{(prefix|sep|month|month_full|month_short|mm|m|yyyy|yy|suffix)\}/g,
      (m) => tokens[m] ?? m
    );
  } else {
    raw = prefix ? `${prefix}${sep}${formattedMonth}${suffix}` : `${formattedMonth}${suffix}`;
  }

  return applyTextCase(raw, tc.textCase);
}

export function formatPayslipRefNumber(
  config: Pick<PayslipConfig, "refConfig">,
  empCode: string,
  yyyyMm: string,
  paidDate?: string | null
): string {
  const rc = config.refConfig || DEFAULT_PAYSLIP_REF_CONFIG;
  const parts =
    rc.monthSource === "ACTUAL_PAID_DATE" &&
    paidDate &&
    /^\d{4}-\d{2}/.test(paidDate)
      ? getMonthParts(paidDate.slice(0, 7), false)
      : getMonthParts(yyyyMm, rc.monthSource === "NEXT_MONTH_PAYOUT");
  const rawCode = String(empCode || "").trim();
  const digitsOnly = rawCode.replace(/\D/g, "");
  const numericNoZero = digitsOnly
    ? digitsOnly.replace(/^0+/, "") || "0"
    : rawCode;
  const digitsKeepZero = digitsOnly || rawCode;

  const empResolved =
    rc.empCodeMode === "NUMERIC_NO_ZERO"
      ? numericNoZero
      : rc.empCodeMode === "DIGITS_KEEP_ZERO"
      ? digitsKeepZero
      : rawCode;

  const prefix = rc.refPrefix ?? "";

  switch (rc.formulaPreset) {
    case "EMPCODE_DASH_MMYY":
      return `${prefix}${empResolved}-${parts.mm}${parts.yy}`;
    case "PREFIX_EMPCODE_MMYY":
      return `${prefix || "SS/"}${empResolved}${parts.mm}${parts.yy}`;
    case "EMPCODE_YYYY_MM":
      return `${prefix}${empResolved}${parts.yyyy}${parts.mm}`;
    case "CUSTOM_PATTERN": {
      const tokens: Record<string, string> = {
        "{ref_prefix}": prefix,
        "{emp_code}": empResolved,
        "{emp_raw}": rawCode,
        "{emp_num}": numericNoZero,
        "{emp_digits}": digitsKeepZero,
        "{mm}": parts.mm,
        "{m}": parts.mStr,
        "{yy}": parts.yy,
        "{yyyy}": parts.yyyy,
        "{month_short}": parts.monthShort,
        "{month_full}": parts.monthFull,
      };
      return (rc.customPattern || "{emp_code}{mm}{yy}").replace(
        /\{(ref_prefix|emp_code|emp_raw|emp_num|emp_digits|mm|m|yy|yyyy|month_short|month_full)\}/g,
        (m) => tokens[m] ?? m
      );
    }
    case "EMPCODE_MM_YY":
    default:
      return `${prefix}${empResolved}${parts.mm}${parts.yy}`;
  }
}

export function resolveOrganizationFavicon(
  org?: {
    companyLogo?: string | null;
    payslipConfig?: {
      faviconSource?: string | null;
      customFaviconUrl?: string | null;
    } | null;
  } | null
): string {
  const favSrc = org?.payslipConfig?.faviconSource;
  const customFav = org?.payslipConfig?.customFaviconUrl?.trim();
  if (favSrc === "CUSTOM" && customFav) {
    return customFav;
  }
  const logo = org?.companyLogo?.trim();
  if (logo) {
    return logo;
  }
  return "/brand/samanvay-icon.png";
}

function resolveFaviconMimeType(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;

  if (/^data:/i.test(trimmed)) {
    const match = trimmed.match(/^data:([^;,]+)[;,]/i);
    const mime = match?.[1]?.trim().toLowerCase();
    return mime && mime.includes("/") ? mime : null;
  }

  const withoutHash = trimmed.split("#")[0] || "";
  const pathname = (withoutHash.split("?")[0] || "").toLowerCase();
  if (pathname === "/api/favicon" || pathname.endsWith("/api/favicon")) {
    return null;
  }

  if (pathname.endsWith(".svg")) return "image/svg+xml";
  if (pathname.endsWith(".png")) return "image/png";
  if (pathname.endsWith(".ico")) return "image/x-icon";
  if (pathname.endsWith(".webp")) return "image/webp";
  if (pathname.endsWith(".jpg") || pathname.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (pathname.endsWith(".gif")) return "image/gif";
  return null;
}

function withFaviconCacheBust(rawHref: string): string {
  const trimmed = rawHref.trim();
  if (!trimmed || /^data:/i.test(trimmed) || /^blob:/i.test(trimmed)) {
    return trimmed;
  }
  const hashIdx = trimmed.indexOf("#");
  const baseAndQuery = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : "";
  const qIdx = baseAndQuery.indexOf("?");
  const pathPart = qIdx >= 0 ? baseAndQuery.slice(0, qIdx) : baseAndQuery;
  const queryPart = qIdx >= 0 ? baseAndQuery.slice(qIdx + 1) : "";
  const params = new URLSearchParams(queryPart);
  params.set("_fav", String(Date.now()));
  return `${pathPart}?${params.toString()}${hash}`;
}

export function syncBrowserFavicon(href: string) {
  if (typeof document === "undefined" || !href) return;
  const head = document.head;
  if (!head) return;

  const trimmed = href.trim();
  if (!trimmed) return;

  const mimeType = resolveFaviconMimeType(trimmed);
  const effectiveHref = withFaviconCacheBust(trimmed);

  // Remove ONLY previously appended links that we own (never React/Next.js-owned nodes)
  const ownLinks = Array.from(
    head.querySelectorAll<HTMLLinkElement>('link[data-samanvay-favicon="true"]')
  );
  for (const own of ownLinks) {
    own.parentNode?.removeChild(own);
  }

  // Update all existing React/Next.js-owned icon links in place without removing them
  for (const rel of ["icon", "shortcut icon", "apple-touch-icon"]) {
    const existing = Array.from(
      head.querySelectorAll<HTMLLinkElement>(`link[rel="${rel}"]`)
    );
    for (const link of existing) {
      link.setAttribute("href", effectiveHref);
      if (mimeType) {
        link.setAttribute("type", mimeType);
      } else {
        link.removeAttribute("type");
      }
    }
  }

  // Append fresh owned icon links at the end of <head> to force immediate browser tab repaint
  for (const rel of ["icon", "shortcut icon"]) {
    const link = document.createElement("link");
    link.rel = rel;
    if (mimeType) {
      link.type = mimeType;
    }
    link.href = effectiveHref;
    link.setAttribute("data-samanvay-favicon", "true");
    head.appendChild(link);
  }
}

export function parsePayslipConfig(rawJson?: string | null): PayslipConfig {
  if (!rawJson) return DEFAULT_PAYSLIP_CONFIG;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object") return DEFAULT_PAYSLIP_CONFIG;
    const titleConfig = normalizePayslipTitleConfig(
      parsed.titleConfig,
      parsed.payslipTitle
    );
    const refConfig = normalizePayslipRefConfig(
      parsed.refConfig,
      parsed.fields?.refNumber
    );
    const sidebarTitleSource: SidebarTitleSource =
      parsed.sidebarTitleSource === "COMPANY_NAME" ||
      parsed.sidebarTitleSource === "BOTH"
        ? parsed.sidebarTitleSource
        : "BRAND_NAME";
    const showSidebarTagline =
      typeof parsed.showSidebarTagline === "boolean"
        ? parsed.showSidebarTagline
        : true;
    const faviconSource: FaviconSource =
      parsed.faviconSource === "CUSTOM" ? "CUSTOM" : "LOGO";
    const customFaviconUrl =
      typeof parsed.customFaviconUrl === "string" &&
      parsed.customFaviconUrl.trim()
        ? parsed.customFaviconUrl.trim()
        : null;
    return {
      ...DEFAULT_PAYSLIP_CONFIG,
      ...parsed,
      sidebarTitleSource,
      showSidebarTagline,
      faviconSource,
      customFaviconUrl,
      payslipTitle: titleConfig.prefixText,
      titleConfig,
      refConfig,
      brandNameColor: normalizeTextColorConfig(
        parsed.brandNameColor,
        DEFAULT_BRAND_NAME_COLOR
      ),
      companyNameColor: normalizeTextColorConfig(
        parsed.companyNameColor,
        DEFAULT_COMPANY_NAME_COLOR
      ),
      taglineColor: normalizeTextColorConfig(
        parsed.taglineColor,
        DEFAULT_TAGLINE_COLOR
      ),
      fields: {
        ...DEFAULT_PAYSLIP_CONFIG.fields,
        ...(parsed.fields || {}),
        refNumber: refConfig.enabled,
      },
    };
  } catch {
    return DEFAULT_PAYSLIP_CONFIG;
  }
}
