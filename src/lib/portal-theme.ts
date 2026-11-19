/**
 * Pure client/server-safe Organization Portal Theme configuration & CSS variable engine.
 * ZERO server-only imports so RootLayout, AppShell, and WorkspaceSettingsCenter
 * can share the exact same color scale & contrast calculations.
 */

import {
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  normalizeDateFormat,
  normalizeTimeFormat,
  type DateFormatPattern,
  type TimeFormatPattern,
} from "@/lib/datetime-format";

export type SidebarThemeStyle = "dark" | "brand" | "light";
export type PortalCardRadius = "compact" | "default" | "relaxed";

export interface PortalThemeConfig {
  presetId: string;
  primaryColor: string;
  sidebarStyle: SidebarThemeStyle;
  sidebarBg: string;
  sidebarText: string;
  sidebarBorder: string;
  topbarBg: string;
  canvasBg: string;
  cardRadius: PortalCardRadius;
  dateFormat: DateFormatPattern;
  timeFormat: TimeFormatPattern;
}

export interface PortalThemePreset {
  id: string;
  name: string;
  description: string;
  theme: PortalThemeConfig;
}

export const DEFAULT_PORTAL_THEME: PortalThemeConfig = {
  presetId: "samanvay",
  primaryColor: "#2573b8",
  sidebarStyle: "dark",
  sidebarBg: "#0f1035",
  sidebarText: "#f4f7fa",
  sidebarBorder: "#181240",
  topbarBg: "#ffffff",
  canvasBg: "#f4f7fa",
  cardRadius: "default",
  dateFormat: DEFAULT_DATE_FORMAT,
  timeFormat: DEFAULT_TIME_FORMAT,
};

const TAILWIND_DEFAULT_INDIGO_SCALE: Record<
  50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950,
  string
> = {
  50: "#eef2ff",
  100: "#e0e7ff",
  200: "#c7d2fe",
  300: "#a5b4fc",
  400: "#818cf8",
  500: "#6366f1",
  600: "#4f46e5",
  700: "#4338ca",
  800: "#3730a3",
  900: "#312e81",
  950: "#1e1b4b",
};

export function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHexColor(hex, "#4f46e5");
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

export function mixHexColors(
  baseHex: string,
  targetHex: string,
  targetWeight: number
): string {
  const w = Math.max(0, Math.min(1, targetWeight));
  const [r1, g1, b1] = hexToRgb(baseHex);
  const [r2, g2, b2] = hexToRgb(targetHex);
  return rgbToHex(
    r1 * (1 - w) + r2 * w,
    g1 * (1 - w) + g2 * w,
    b1 * (1 - w) + b2 * w
  );
}

/**
 * Relative sRGB luminance check — determines whether text over a surface hex
 * should use dark ink (true) or crisp white/slate-200 ink (false).
 */
export function isLightHexColor(hex: string): boolean {
  const [r8, g8, b8] = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum =
    0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);
  return lum > 0.45;
}

export function deriveSidebarColorsForStyle(
  style: SidebarThemeStyle,
  primaryHex: string
): Pick<PortalThemeConfig, "sidebarBg" | "sidebarText" | "sidebarBorder"> {
  const accent = normalizeHexColor(primaryHex, DEFAULT_PORTAL_THEME.primaryColor);
  if (style === "light") {
    return {
      sidebarBg: "#ffffff",
      sidebarText: "#1e293b",
      sidebarBorder: "#e2e8f0",
    };
  }
  if (style === "brand") {
    return {
      sidebarBg: mixHexColors("#070b14", accent, 0.28),
      sidebarText: mixHexColors("#f8fafc", accent, 0.12),
      sidebarBorder: mixHexColors("#0b1120", accent, 0.42),
    };
  }
  return {
    sidebarBg: "#0f172a",
    sidebarText: "#e2e8f0",
    sidebarBorder: "#1e293b",
  };
}

export const PORTAL_THEME_PRESETS: PortalThemePreset[] = [
  {
    id: "samanvay",
    name: "Samanvay Official (Cerulean & Midnight)",
    description: "Official Midnight Navy sidebar, Cerulean Blue controls & Ice Gray-White canvas",
    theme: { ...DEFAULT_PORTAL_THEME },
  },
  {
    id: "samanvay_teal",
    name: "Samanvay Vibrant Teal (Attendance)",
    description: "Midnight Navy sidebar paired with Vibrant Teal #1CA39E primary actions",
    theme: {
      presetId: "samanvay_teal",
      primaryColor: "#1ca39e",
      sidebarStyle: "dark",
      sidebarBg: "#0f1035",
      sidebarText: "#f4f7fa",
      sidebarBorder: "#181240",
      topbarBg: "#ffffff",
      canvasBg: "#f4f7fa",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "samanvay_cobalt",
    name: "Samanvay Royal Cobalt (Payroll)",
    description: "Deep Indigo Navy #181240 sidebar paired with Royal Cobalt #3A53B4 accents",
    theme: {
      presetId: "samanvay_cobalt",
      primaryColor: "#3a53b4",
      sidebarStyle: "dark",
      sidebarBg: "#181240",
      sidebarText: "#f4f7fa",
      sidebarBorder: "#261e5c",
      topbarBg: "#ffffff",
      canvasBg: "#f4f7fa",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "samanvay_indigo",
    name: "Samanvay Violet-Indigo (Inventory)",
    description: "Midnight Navy sidebar with Deep Violet-Indigo #38286E inventory accents",
    theme: {
      presetId: "samanvay_indigo",
      primaryColor: "#38286e",
      sidebarStyle: "dark",
      sidebarBg: "#0f1035",
      sidebarText: "#f4f7fa",
      sidebarBorder: "#181240",
      topbarBg: "#ffffff",
      canvasBg: "#f4f7fa",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "indigo",
    name: "Indigo Classic",
    description: "Legacy Samanvay slate sidebar with crisp indigo accents",
    theme: {
      presetId: "indigo",
      primaryColor: "#4f46e5",
      sidebarStyle: "dark",
      sidebarBg: "#0f172a",
      sidebarText: "#e2e8f0",
      sidebarBorder: "#1e293b",
      topbarBg: "#ffffff",
      canvasBg: "#f8fafc",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "emerald",
    name: "Emerald Corporate",
    description: "Deep forest sidebar, emerald actions & soft mint canvas",
    theme: {
      presetId: "emerald",
      primaryColor: "#059669",
      sidebarStyle: "brand",
      sidebarBg: "#062c21",
      sidebarText: "#ecfdf5",
      sidebarBorder: "#0b4635",
      topbarBg: "#ffffff",
      canvasBg: "#f4fbf8",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "royal",
    name: "Royal Sapphire",
    description: "Executive navy sidebar, vibrant blue controls & ice canvas",
    theme: {
      presetId: "royal",
      primaryColor: "#2563eb",
      sidebarStyle: "brand",
      sidebarBg: "#0b1e3f",
      sidebarText: "#eff6ff",
      sidebarBorder: "#173466",
      topbarBg: "#ffffff",
      canvasBg: "#f5f8ff",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "violet",
    name: "Violet Studio",
    description: "Creative plum navigation with studio violet highlights",
    theme: {
      presetId: "violet",
      primaryColor: "#7c3aed",
      sidebarStyle: "brand",
      sidebarBg: "#1e1038",
      sidebarText: "#f5f3ff",
      sidebarBorder: "#321c5a",
      topbarBg: "#ffffff",
      canvasBg: "#faf7ff",
      cardRadius: "relaxed",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "teal",
    name: "Teal Ocean",
    description: "Calm deep-teal navigation with modern cyan-teal highlights",
    theme: {
      presetId: "teal",
      primaryColor: "#0d9488",
      sidebarStyle: "brand",
      sidebarBg: "#08282b",
      sidebarText: "#f0fdfa",
      sidebarBorder: "#114449",
      topbarBg: "#ffffff",
      canvasBg: "#f3faf9",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "amber",
    name: "Amber Executive",
    description: "Warm charcoal sidebar paired with rich amber-gold controls",
    theme: {
      presetId: "amber",
      primaryColor: "#d97706",
      sidebarStyle: "dark",
      sidebarBg: "#1c1917",
      sidebarText: "#fafaf9",
      sidebarBorder: "#292524",
      topbarBg: "#ffffff",
      canvasBg: "#fcfaf6",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "rose",
    name: "Rose Modern",
    description: "Deep burgundy sidebar with vivid crimson-rose accents",
    theme: {
      presetId: "rose",
      primaryColor: "#e11d48",
      sidebarStyle: "brand",
      sidebarBg: "#2a0c17",
      sidebarText: "#fff1f2",
      sidebarBorder: "#481629",
      topbarBg: "#ffffff",
      canvasBg: "#fdf7f8",
      cardRadius: "relaxed",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
  {
    id: "light_clean",
    name: "Clean Light Minimal",
    description: "Crisp white sidebar with ocean-sky primary controls",
    theme: {
      presetId: "light_clean",
      primaryColor: "#0284c7",
      sidebarStyle: "light",
      sidebarBg: "#ffffff",
      sidebarText: "#1e293b",
      sidebarBorder: "#e2e8f0",
      topbarBg: "#ffffff",
      canvasBg: "#f1f5f9",
      cardRadius: "default",
      dateFormat: DEFAULT_DATE_FORMAT,
      timeFormat: DEFAULT_TIME_FORMAT,
    },
  },
];

export function parsePortalThemeConfig(
  raw?: string | Record<string, unknown> | PortalThemeConfig | null
): PortalThemeConfig {
  let obj: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = {};
    }
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  const sidebarStyle: SidebarThemeStyle =
    obj.sidebarStyle === "light" ||
    obj.sidebarStyle === "brand" ||
    obj.sidebarStyle === "dark"
      ? obj.sidebarStyle
      : DEFAULT_PORTAL_THEME.sidebarStyle;

  const cardRadius: PortalCardRadius =
    obj.cardRadius === "compact" ||
    obj.cardRadius === "relaxed" ||
    obj.cardRadius === "default"
      ? obj.cardRadius
      : DEFAULT_PORTAL_THEME.cardRadius;

  const primaryColor = normalizeHexColor(
    obj.primaryColor,
    DEFAULT_PORTAL_THEME.primaryColor
  );

  return {
    presetId:
      typeof obj.presetId === "string" && obj.presetId.trim()
        ? obj.presetId.trim()
        : DEFAULT_PORTAL_THEME.presetId,
    primaryColor,
    sidebarStyle,
    sidebarBg: normalizeHexColor(obj.sidebarBg, DEFAULT_PORTAL_THEME.sidebarBg),
    sidebarText: normalizeHexColor(
      obj.sidebarText,
      isLightHexColor(
        normalizeHexColor(obj.sidebarBg, DEFAULT_PORTAL_THEME.sidebarBg)
      )
        ? "#1e293b"
        : DEFAULT_PORTAL_THEME.sidebarText
    ),
    sidebarBorder: normalizeHexColor(
      obj.sidebarBorder,
      DEFAULT_PORTAL_THEME.sidebarBorder
    ),
    topbarBg: normalizeHexColor(obj.topbarBg, DEFAULT_PORTAL_THEME.topbarBg),
    canvasBg: normalizeHexColor(obj.canvasBg, DEFAULT_PORTAL_THEME.canvasBg),
    cardRadius,
    dateFormat: normalizeDateFormat(
      obj.dateFormat,
      DEFAULT_PORTAL_THEME.dateFormat
    ),
    timeFormat: normalizeTimeFormat(
      obj.timeFormat,
      DEFAULT_PORTAL_THEME.timeFormat
    ),
  };
}

export function generateColorScale(
  primaryHex: string
): Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950, string> {
  const norm = normalizeHexColor(primaryHex, DEFAULT_PORTAL_THEME.primaryColor);
  if (norm === "#4f46e5") {
    return { ...TAILWIND_DEFAULT_INDIGO_SCALE };
  }
  return {
    50: mixHexColors(norm, "#ffffff", 0.93),
    100: mixHexColors(norm, "#ffffff", 0.86),
    200: mixHexColors(norm, "#ffffff", 0.73),
    300: mixHexColors(norm, "#ffffff", 0.54),
    400: mixHexColors(norm, "#ffffff", 0.32),
    500: mixHexColors(norm, "#ffffff", 0.14),
    600: norm,
    700: mixHexColors(norm, "#060913", 0.16),
    800: mixHexColors(norm, "#060913", 0.34),
    900: mixHexColors(norm, "#060913", 0.52),
    950: mixHexColors(norm, "#060913", 0.72),
  };
}

export function buildPortalThemeCssVars(
  themeInput?: Partial<PortalThemeConfig> | null
): Record<string, string> {
  const theme = parsePortalThemeConfig(
    (themeInput as Record<string, unknown> | null) || null
  );
  const scale = generateColorScale(theme.primaryColor);
  const radiusValue =
    theme.cardRadius === "compact"
      ? "0.625rem"
      : theme.cardRadius === "relaxed"
      ? "1.25rem"
      : "1rem";

  return {
    "--color-indigo-50": scale[50],
    "--color-indigo-100": scale[100],
    "--color-indigo-200": scale[200],
    "--color-indigo-300": scale[300],
    "--color-indigo-400": scale[400],
    "--color-indigo-500": scale[500],
    "--color-indigo-600": scale[600],
    "--color-indigo-700": scale[700],
    "--color-indigo-800": scale[800],
    "--color-indigo-900": scale[900],
    "--color-indigo-950": scale[950],
    "--org-primary": scale[600],
    "--org-sidebar-bg": theme.sidebarBg,
    "--org-sidebar-text": theme.sidebarText,
    "--org-sidebar-border": theme.sidebarBorder,
    "--org-topbar-bg": theme.topbarBg,
    "--org-canvas-bg": theme.canvasBg,
    "--org-card-radius": radiusValue,
  };
}
