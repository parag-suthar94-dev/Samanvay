import { type DocumentCategoryKey } from "@/lib/rbac";
import {
  DEFAULT_COMPANY_NAME_COLOR,
  DEFAULT_TAGLINE_COLOR,
  normalizeTextColorConfig,
  type TextColorConfig,
} from "@/lib/payslip-config";

export type HeaderMode = "DESIGNED" | "IMAGE_BANNER" | "NONE_PREPRINTED";
export type FooterMode = "DESIGNED" | "IMAGE_BANNER" | "NONE_PREPRINTED";

/** How a header/footer banner image is sized inside its box. */
export type BannerImageFit = "CONTAIN" | "COVER" | "STRETCH" | "ORIGINAL";
/** How far the banner box extends on the A4 sheet. */
export type BannerImageSpan = "WITHIN_MARGINS" | "FULL_WIDTH" | "FULL_BLEED";
export type BannerImageAlign = "LEFT" | "CENTER" | "RIGHT";

export const BANNER_FIT_OPTIONS: Array<{
  id: BannerImageFit;
  label: string;
  hint: string;
}> = [
  { id: "CONTAIN", label: "Fit", hint: "Whole image visible, keeps proportions" },
  { id: "COVER", label: "Fill", hint: "Fills the box, crops overflow, keeps proportions" },
  { id: "STRETCH", label: "Stretch", hint: "Stretches to exact width × height (may distort)" },
  { id: "ORIGINAL", label: "Original", hint: "Natural size, shrinks only if too large" },
];

export const BANNER_SPAN_OPTIONS: Array<{
  id: BannerImageSpan;
  label: string;
  hint: string;
}> = [
  { id: "WITHIN_MARGINS", label: "Leave Margins", hint: "Inside the A4 page margins" },
  { id: "FULL_WIDTH", label: "Edge to Edge (Sides)", hint: "Touches left & right paper edges" },
  { id: "FULL_BLEED", label: "Full Bleed (Border to Border)", hint: "Touches sides and top (header) / bottom (footer) paper edge" },
];

/**
 * Shared geometry for header / footer banner images so the live preview,
 * print and saved standalone HTML render identically on A4.
 * Returns kebab-case CSS declarations for wrapper and image.
 */
export function getBannerImageLayout(
  lh: Pick<
    LetterheadConfig,
    | "pageMarginMm"
    | "headerBannerHeightPx"
    | "headerBannerFit"
    | "headerBannerSpan"
    | "headerBannerAlign"
    | "footerBannerHeightPx"
    | "footerBannerFit"
    | "footerBannerSpan"
    | "footerBannerAlign"
  >,
  which: "HEADER" | "FOOTER"
): { wrapper: Record<string, string>; img: Record<string, string> } {
  const m = Number(lh.pageMarginMm) || 18;
  const isHeader = which === "HEADER";
  const fit: BannerImageFit =
    (isHeader ? lh.headerBannerFit : lh.footerBannerFit) || "CONTAIN";
  const span: BannerImageSpan =
    (isHeader ? lh.headerBannerSpan : lh.footerBannerSpan) || "WITHIN_MARGINS";
  const align: BannerImageAlign =
    (isHeader ? lh.headerBannerAlign : lh.footerBannerAlign) || "CENTER";
  const h = Math.max(
    20,
    Number(isHeader ? lh.headerBannerHeightPx : lh.footerBannerHeightPx) ||
      (isHeader ? 110 : 75)
  );

  const sideMargin = span === "WITHIN_MARGINS" ? "0" : `-${m}mm`;
  const edgeMargin = span === "FULL_BLEED" ? `-${m}mm` : "0";
  const wrapper: Record<string, string> = {
    display: "flex",
    "justify-content":
      align === "LEFT" ? "flex-start" : align === "RIGHT" ? "flex-end" : "center",
    overflow: "hidden",
    margin: isHeader
      ? `${edgeMargin} ${sideMargin} 0 ${sideMargin}`
      : `0 ${sideMargin} ${edgeMargin} ${sideMargin}`,
  };

  const objPos =
    align === "LEFT" ? "left center" : align === "RIGHT" ? "right center" : "center";

  let img: Record<string, string>;
  if (fit === "COVER" || fit === "STRETCH") {
    img = {
      display: "block",
      width: "100%",
      height: `${h}px`,
      "object-fit": fit === "COVER" ? "cover" : "fill",
      "object-position": objPos,
    };
  } else if (fit === "ORIGINAL") {
    img = {
      display: "block",
      width: "auto",
      height: "auto",
      "max-width": "100%",
      "max-height": `${h}px`,
    };
  } else {
    img = {
      display: "block",
      width: "100%",
      height: "auto",
      "max-height": `${h}px`,
      "object-fit": "contain",
      "object-position": objPos,
    };
  }
  return { wrapper, img };
}

/**
 * Computes the proportional A4 CSS pixel height for an uploaded Header / Footer
 * banner image based on its real pixel dimensions and target horizontal span.
 */
export function computeBannerAutoHeightPx(
  naturalW: number,
  naturalH: number,
  span: BannerImageSpan | undefined,
  pageMarginMm: number | undefined,
  minH: number,
  maxH: number
): number {
  if (!naturalW || !naturalH || naturalW <= 0 || naturalH <= 0) {
    return Math.round((minH + maxH) / 2);
  }
  const m = Number(pageMarginMm) || 18;
  const boxWidthMm =
    (span || "WITHIN_MARGINS") === "WITHIN_MARGINS"
      ? Math.max(80, 210 - m * 2)
      : 210;
  const boxWidthPx = (boxWidthMm / 25.4) * 96;
  const proportionalH = Math.round(boxWidthPx * (naturalH / naturalW));
  return Math.max(minH, Math.min(maxH, proportionalH));
}

/** Converts kebab-case declarations to a React style object. */
export function cssDeclsToReactStyle(
  decls: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(decls)) {
    out[k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  }
  return out;
}

/** Converts kebab-case declarations to an inline `style=""` string. */
export function cssDeclsToInline(decls: Record<string, string>): string {
  return Object.entries(decls)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
}

export type HeaderLayoutStyle =
  | "SPLIT_LEFT_LOGO"
  | "LOGO_LEFT_TEXT_RIGHT"
  | "CENTERED_CREST"
  | "SPLIT_RIGHT_LOGO"
  | "MODERN_RIBBON"
  | "EXECUTIVE_BOX";

export type ContactPlacement =
  | "BESIDE_HEADER"
  | "ABOVE_DIVIDER"
  | "BELOW_DIVIDER";

export type ContactStripAlign = "LEFT" | "CENTER" | "RIGHT" | "SPREAD";

export type ContactIconColorMode = "PRIMARY" | "ACCENT" | "CUSTOM";

export type LogoCaptionWeight = "NORMAL" | "MEDIUM" | "SEMIBOLD" | "BOLD";

export const LOGO_CAPTION_WEIGHT_CSS: Record<LogoCaptionWeight, number> = {
  NORMAL: 400,
  MEDIUM: 500,
  SEMIBOLD: 600,
  BOLD: 800,
};

export type FooterLayoutStyle =
  | "CENTERED_STACK"
  | "SPLIT_TWO_COL"
  | "THREE_COL_GRID";

export type LetterheadFontKey =
  | "INTER"
  | "GEORGIA"
  | "TIMES"
  | "MERRIWEATHER"
  | "LORA"
  | "ROBOTO"
  | "MONO";

export type PageBorderStyle =
  | "NONE"
  | "SUBTLE"
  | "DOUBLE_FRAME"
  | "TOP_BOTTOM_ACCENT";

export type DividerStyle = "SOLID" | "DOUBLE" | "GRADIENT" | "ACCENT_BAR";

export type SectionFontKey = LetterheadFontKey | "INHERIT";

/** Color settings for a header / footer divider line; fields used depend on DividerStyle. */
export interface DividerColorConfig {
  followTheme: boolean;
  color1: string;
  color2: string;
  color3: string;
  useThirdStop: boolean;
  splitPercent: number; // ACCENT_BAR: width % of first color
  gradientAngle: number; // GRADIENT: direction in degrees
  fadeOut: boolean; // GRADIENT: fade the end into transparent
  thicknessPx: number; // 0 = auto per style
}

export const DEFAULT_DIVIDER_COLOR_CONFIG: DividerColorConfig = {
  followTheme: true,
  color1: "#312e81",
  color2: "#4f46e5",
  color3: "#0d9488",
  useThirdStop: false,
  splitPercent: 66,
  gradientAngle: 90,
  fadeOut: true,
  thicknessPx: 0,
};

export type DividerSpec =
  | { kind: "BORDER"; borderTop: string }
  | { kind: "GRADIENT"; height: number; backgroundImage: string }
  | {
      kind: "SPLIT";
      height: number;
      color1: string;
      color2: string;
      splitPercent: number;
    };

/** Resolves a divider line to concrete CSS values (shared by live preview & vault HTML). */
export function getDividerSpec(
  style: DividerStyle,
  cfgRaw: Partial<DividerColorConfig> | undefined,
  lh: Pick<LetterheadConfig, "primaryColor" | "secondaryColor">
): DividerSpec {
  const cfg = { ...DEFAULT_DIVIDER_COLOR_CONFIG, ...(cfgRaw || {}) };
  const c1 = cfg.followTheme ? lh.primaryColor : cfg.color1 || lh.primaryColor;
  const c2 = cfg.followTheme
    ? lh.secondaryColor
    : cfg.color2 || lh.secondaryColor;
  const t = Number(cfg.thicknessPx) || 0;

  if (style === "ACCENT_BAR") {
    return {
      kind: "SPLIT",
      height: t || 5,
      color1: c1,
      color2: c2,
      splitPercent: Math.min(95, Math.max(5, Number(cfg.splitPercent) || 66)),
    };
  }
  if (style === "GRADIENT") {
    const stops = [c1, c2];
    if (!cfg.followTheme && cfg.useThirdStop && cfg.color3) stops.push(cfg.color3);
    if (cfg.fadeOut) stops.push("transparent");
    const angle = Number.isFinite(Number(cfg.gradientAngle))
      ? Number(cfg.gradientAngle)
      : 90;
    return {
      kind: "GRADIENT",
      height: t || 4,
      backgroundImage: `linear-gradient(${angle}deg, ${stops.join(", ")})`,
    };
  }
  if (style === "DOUBLE") {
    return { kind: "BORDER", borderTop: `${Math.max(3, t || 4)}px double ${c1}` };
  }
  return { kind: "BORDER", borderTop: `${t || 2}px solid ${c1}` };
}

export function dividerSpecToHtml(spec: DividerSpec, marginCss: string): string {
  if (spec.kind === "SPLIT") {
    return `<div style="display:flex;height:${spec.height}px;border-radius:9px;overflow:hidden;${marginCss}"><div style="width:${spec.splitPercent}%;background:${spec.color1};"></div><div style="width:${
      100 - spec.splitPercent
    }%;background:${spec.color2};"></div></div>`;
  }
  if (spec.kind === "GRADIENT") {
    return `<div style="height:${spec.height}px;border-radius:9px;background-image:${spec.backgroundImage};${marginCss}"></div>`;
  }
  return `<div style="border-top:${spec.borderTop};${marginCss}"></div>`;
}

export type WatermarkMode = "ORG_LOGO" | "CUSTOM_IMAGE" | "TEXT";

export type GenderPronounMode = "AUTO" | "MALE" | "FEMALE" | "NEUTRAL";
export type FemaleMaritalMode = "AUTO" | "MARRIED" | "UNMARRIED";

export interface OrganizationIdentity {
  brandName: string;
  companyName: string;
  companyTagline: string;
  companyAddress: string;
  companyLogo: string | null;
  companyEmail: string;
  companyPhone: string;
  companyWebsite: string;
  companyTaxId: string;
  companyGstin?: string | null;
  companyTan?: string | null;
  companyCin?: string | null;
  companyPan?: string | null;
  companyContacts?: Array<{
    id?: string;
    role?: string;
    label?: string;
    name?: string;
    phone?: string;
    email?: string;
    isPrimary?: boolean;
  }>;
  companyNameColor?: TextColorConfig;
  taglineColor?: TextColorConfig;
}

/** Auto-derives a 10-character PAN from a valid 15-character Indian GSTIN. */
export function derivePanFromGstin(gstin?: string | null): string {
  const clean = String(gstin || "").trim().toUpperCase();
  if (clean.length !== 15) return "";
  const candidate = clean.slice(2, 12);
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(candidate) ? candidate : "";
}

/** A reusable signature or stamp image in the letterhead library. */
export interface SignAsset {
  id: string;
  label: string;
  /** Processed image actually printed (transparent PNG after edits). */
  url: string;
  /** Untouched upload, so edits can be redone / reverted. */
  originalUrl?: string;
  removeBg?: boolean;
  /** 0–100 background removal strength. */
  bgTolerance?: number;
  /** Ink tint colour; empty = original colours. */
  color?: string;
  /** Real pixel size of the uploaded image (for aspect ratio). */
  naturalW?: number;
  naturalH?: number;
  /** Independent saved position, size, rotation & aspect-lock for this specific sign/stamp. */
  placement?: AssetPlacement;
}

/** Width ÷ height of an asset, or null when unknown. */
export function getAssetRatio(a?: Pick<SignAsset, "naturalW" | "naturalH"> | null): number | null {
  if (!a || !a.naturalW || !a.naturalH) return null;
  return a.naturalW / a.naturalH;
}

/**
 * Makes a placement box match the image's real aspect ratio (only when
 * keepAspect is on). Preserves visual area so switching between round seals
 * (1:1) and wide rectangular stamps / signatures feels natural, and leaves
 * user-resized boxes untouched when their ratio already matches the image.
 */
export function fitPlacementToRatio<T extends AssetPlacement>(
  pl: T,
  ratio: number | null | undefined
): T {
  if (!pl.keepAspect || !ratio || !Number.isFinite(ratio) || ratio <= 0) return pl;
  const curRatio = pl.w / Math.max(1, pl.h);
  if (
    Math.abs(curRatio - ratio) / ratio < 0.025 ||
    Math.abs(pl.w - pl.h * ratio) <= 1.5
  ) {
    return pl;
  }
  const area = Math.max(400, pl.w * pl.h);
  const w = Math.max(16, Math.min(700, Math.round(Math.sqrt(area * ratio))));
  const h = Math.max(12, Math.min(500, Math.round(w / ratio)));
  const cx = pl.x + pl.w / 2;
  const cy = pl.y + pl.h / 2;
  const nx = Math.round(cx - w / 2);
  return {
    ...pl,
    w,
    h,
    x: pl.x >= 0 ? Math.max(0, nx) : nx,
    y: Math.round(cy - h / 2),
  };
}

/** Free position/size of a signature or stamp inside the signatory area (px at A4 96dpi). */
export interface AssetPlacement {
  x: number;
  y: number;
  w: number;
  h: number;
  keepAspect: boolean;
  /** Clockwise rotation in degrees (−180 … 180), around the box centre. */
  rotation?: number;
}

export const DEFAULT_SIGNATURE_PLACEMENT: AssetPlacement = {
  x: 0,
  y: 4,
  w: 150,
  h: 50,
  keepAspect: true,
};

export const DEFAULT_STAMP_PLACEMENT: AssetPlacement = {
  x: 165,
  y: -6,
  w: 70,
  h: 70,
  keepAspect: true,
};

export function normalizePlacement(
  raw: Partial<AssetPlacement> | null | undefined,
  fallback: AssetPlacement
): AssetPlacement {
  const p = { ...fallback, ...(raw || {}) };
  const num = (v: unknown, d: number) =>
    Number.isFinite(Number(v)) ? Number(v) : d;
  return {
    x: Math.round(num(p.x, fallback.x)),
    y: Math.round(num(p.y, fallback.y)),
    w: Math.max(16, Math.min(700, Math.round(num(p.w, fallback.w)))),
    h: Math.max(12, Math.min(500, Math.round(num(p.h, fallback.h)))),
    keepAspect: p.keepAspect !== false,
    rotation: (() => {
      let r = Math.round(num(p.rotation, 0)) % 360;
      if (r > 180) r -= 360;
      if (r <= -180) r += 360;
      return r;
    })(),
  };
}

/** Picks the signature / stamp image + its own saved placement (per-document → per-template → default → legacy). */
export function resolveSignAssets(
  lh: Pick<
    LetterheadConfig,
    | "signatureLibrary"
    | "stampLibrary"
    | "activeSignatureId"
    | "activeStampId"
    | "signatureImageUrl"
    | "stampImageUrl"
    | "signaturePlacement"
    | "stampPlacement"
  >,
  pick?: { signatureId?: string | null; stampId?: string | null }
): {
  signatureUrl: string | null;
  stampUrl: string | null;
  signatureRatio: number | null;
  stampRatio: number | null;
  signatureAsset: SignAsset | null;
  stampAsset: SignAsset | null;
  signaturePlacement: AssetPlacement;
  stampPlacement: AssetPlacement;
} {
  const choose = (
    lib: SignAsset[] | undefined,
    ids: Array<string | null | undefined>,
    legacy: string | null,
    legacyPlacement: AssetPlacement | undefined,
    defaultPlacement: AssetPlacement
  ): {
    url: string | null;
    ratio: number | null;
    asset: SignAsset | null;
    placement: AssetPlacement;
  } => {
    const list = Array.isArray(lib) ? lib : [];
    const fallbackPl = normalizePlacement(legacyPlacement, defaultPlacement);
    for (const id of ids) {
      if (id === "__NONE__") {
        return { url: null, ratio: null, asset: null, placement: fallbackPl };
      }
      if (!id) continue;
      const hit = list.find((a) => a.id === id);
      if (hit) {
        const ratio = getAssetRatio(hit);
        const pl = fitPlacementToRatio(
          normalizePlacement(
            hit.placement || fallbackPl,
            defaultPlacement
          ),
          ratio
        );
        return { url: hit.url, ratio, asset: hit, placement: pl };
      }
    }
    if (list[0]) {
      const ratio = getAssetRatio(list[0]);
      const pl = fitPlacementToRatio(
        normalizePlacement(list[0].placement || fallbackPl, defaultPlacement),
        ratio
      );
      return { url: list[0].url, ratio, asset: list[0], placement: pl };
    }
    return { url: legacy || null, ratio: null, asset: null, placement: fallbackPl };
  };
  const sig = choose(
    lh.signatureLibrary,
    [pick?.signatureId, lh.activeSignatureId],
    lh.signatureImageUrl,
    lh.signaturePlacement,
    DEFAULT_SIGNATURE_PLACEMENT
  );
  const st = choose(
    lh.stampLibrary,
    [pick?.stampId, lh.activeStampId],
    lh.stampImageUrl,
    lh.stampPlacement,
    DEFAULT_STAMP_PLACEMENT
  );
  return {
    signatureUrl: sig.url,
    stampUrl: st.url,
    signatureRatio: sig.ratio,
    stampRatio: st.ratio,
    signatureAsset: sig.asset,
    stampAsset: st.asset,
    signaturePlacement: sig.placement,
    stampPlacement: st.placement,
  };
}

/**
 * Updates the saved placement (`x, y, w, h, rotation, keepAspect`) on the
 * currently active Signature or Stamp asset itself, so switching between
 * multiple signatures/stamps preserves each item's own independent settings.
 */
export function updateActiveSignAssetPlacement(
  lh: LetterheadConfig,
  which: "signature" | "stamp",
  nextPlacement: AssetPlacement,
  pickId?: string | null
): LetterheadConfig {
  const isSig = which === "signature";
  const fallback = isSig ? DEFAULT_SIGNATURE_PLACEMENT : DEFAULT_STAMP_PLACEMENT;
  const cleanPl = normalizePlacement(nextPlacement, fallback);
  const lib = isSig ? lh.signatureLibrary || [] : lh.stampLibrary || [];
  const activeId = isSig ? lh.activeSignatureId : lh.activeStampId;
  const targetId =
    (pickId && pickId !== "__NONE__" ? pickId : null) ||
    lib.find((a) => a.id === activeId)?.id ||
    lib[0]?.id ||
    null;

  if (!targetId) {
    return {
      ...lh,
      [isSig ? "signaturePlacement" : "stampPlacement"]: cleanPl,
    };
  }

  const nextLib = lib.map((item) =>
    item.id === targetId ? { ...item, placement: cleanPl } : item
  );
  const isDefaultActive =
    !pickId ||
    targetId === (lib.find((a) => a.id === activeId)?.id || lib[0]?.id);

  return {
    ...lh,
    [isSig ? "signatureLibrary" : "stampLibrary"]: nextLib,
    ...(isDefaultActive
      ? { [isSig ? "signaturePlacement" : "stampPlacement"]: cleanPl }
      : {}),
  };
}

export interface LetterheadConfig {
  // Organization Sync vs Custom Identity
  useOrgDefaults: boolean;
  syncOrgBrandColors: boolean;
  companyName: string;
  tagline: string;
  companyNameColor: TextColorConfig;
  taglineColor: TextColorConfig;
  cin: string;
  tin: string;
  gstin: string;
  pan: string;
  regNumber: string;
  registeredAddress: string;
  branchAddress: string;
  phone: string;
  altPhone: string;
  email: string;
  website: string;
  jurisdictionCity: string;

  // Header Options
  headerMode: HeaderMode;
  headerBannerUrl: string | null;
  headerBannerHeightPx: number;
  headerBannerFit: BannerImageFit;
  headerBannerSpan: BannerImageSpan;
  headerBannerAlign: BannerImageAlign;
  preprintedTopMarginMm: number;
  headerLayout: HeaderLayoutStyle;
  logoSource: "ORGANIZATION" | "CUSTOM" | "HIDDEN";
  customLogoUrl: string | null;
  logoHeightPx: number;
  showTagline: boolean;
  showRegIdsInHeader: boolean;
  showContactInHeader: boolean;
  showHeaderDivider: boolean;
  headerDividerStyle: DividerStyle;
  headerDivider: DividerColorConfig;
  headerBgColor: string;
  headerFontFamily: SectionFontKey;
  companyNameFontSizePx: number;
  taglineFontSizePx: number;
  regIdsColor: string;
  regIdsFontSizePx: number;
  contactFontSizePx: number;
  showLogoCaption: boolean;
  logoCaptionText: string;
  logoCaptionUseCompanyColors: boolean;
  logoCaptionColor: TextColorConfig;
  logoCaptionFontSizePx: number;
  logoCaptionWeight: LogoCaptionWeight;

  // Contact Line Placement & Icon Set
  contactPlacement: ContactPlacement;
  contactStripAlign: ContactStripAlign;
  contactTextColor: string;
  showContactIcons: boolean;
  contactIconColorMode: ContactIconColorMode;
  contactIconColor: string;
  contactIconSizePx: number;

  // Footer Options
  footerMode: FooterMode;
  footerBannerUrl: string | null;
  footerBannerHeightPx: number;
  footerBannerFit: BannerImageFit;
  footerBannerSpan: BannerImageSpan;
  footerBannerAlign: BannerImageAlign;
  preprintedBottomMarginMm: number;
  footerLayout: FooterLayoutStyle;
  showAddressInFooter: boolean;
  showContactInFooter: boolean;
  showRegIdsInFooter: boolean;
  showWebsiteInFooter: boolean;
  showPageNumbers: boolean;
  showFooterDivider: boolean;
  footerDividerStyle: DividerStyle;
  footerDivider: DividerColorConfig;
  showFooterNote: boolean;
  customFooterNote: string;
  footerNoteColor: string;
  footerNoteItalic: boolean;
  footerBgColor: string;
  footerFontFamily: SectionFontKey;
  footerTextColor: string;
  footerLabelColor: string;
  footerFontSizePx: number;

  // Fonts, Colors & Framing
  fontFamily: LetterheadFontKey;
  bodyFontSizePt: number;
  lineHeight: number;
  textAlign: "justify" | "left";
  pageMarginMm: number;
  pageBorderStyle: PageBorderStyle;
  primaryColor: string;
  secondaryColor: string;
  headingColor: string;
  bodyTextColor: string;
  pageBgColor: string;
  bodyBgColor: string;

  // Watermark
  showWatermark: boolean;
  watermarkMode: WatermarkMode;
  watermarkImageUrl: string | null;
  watermarkText: string;
  watermarkOpacity: number;
  watermarkSizePx: number;

  // Signatory & Company Seal
  /** Legacy combined switch (kept for older saved configs). */
  showRefAndDateBar: boolean;
  /** Separate switches; undefined falls back to showRefAndDateBar. */
  showRefNumber?: boolean;
  showIssueDate?: boolean;
  signatoryName: string;
  signatoryDesignation: string;
  signatoryDepartment: string;
  signatureImageUrl: string | null;
  showStamp: boolean;
  stampImageUrl: string | null;
  /** Master switch for the whole company signatory block. */
  showSignatoryBlock: boolean;
  showForCompanyLine: boolean;
  showSignatureImage: boolean;
  showSignatoryName: boolean;
  showSignatoryDesignation: boolean;
  /** Multiple uploaded signatures / stamps to choose from. */
  signatureLibrary: SignAsset[];
  stampLibrary: SignAsset[];
  activeSignatureId: string | null;
  activeStampId: string | null;
  /** Height reserved for the signature/stamp area in the signatory block. */
  signAreaHeightPx: number;
  signaturePlacement: AssetPlacement;
  stampPlacement: AssetPlacement;
}

export const DEFAULT_LETTERHEAD_CONFIG: LetterheadConfig = {
  useOrgDefaults: true,
  syncOrgBrandColors: true,
  companyName: "Samanvay Unified Operations",
  tagline: "Excellence in Operations & People Management",
  companyNameColor: DEFAULT_COMPANY_NAME_COLOR,
  taglineColor: DEFAULT_TAGLINE_COLOR,
  cin: "U72900MH2022PTC384910",
  tin: "",
  gstin: "27AABCO1234F1Z5",
  pan: "AABCO1234F",
  regNumber: "",
  registeredAddress: "2nd Floor, Corporate Tech Park, Mumbai - 400001",
  branchAddress: "",
  phone: "+91 22 4000 8800",
  altPhone: "",
  email: "hr@samanvay.in",
  website: "www.samanvay.in",
  jurisdictionCity: "Mumbai",

  headerMode: "DESIGNED",
  headerBannerUrl: null,
  headerBannerHeightPx: 110,
  headerBannerFit: "CONTAIN",
  headerBannerSpan: "WITHIN_MARGINS",
  headerBannerAlign: "CENTER",
  preprintedTopMarginMm: 45,
  headerLayout: "SPLIT_LEFT_LOGO",
  logoSource: "ORGANIZATION",
  customLogoUrl: null,
  logoHeightPx: 54,
  showTagline: true,
  showRegIdsInHeader: true,
  showContactInHeader: true,
  showHeaderDivider: true,
  headerDividerStyle: "ACCENT_BAR",
  headerDivider: DEFAULT_DIVIDER_COLOR_CONFIG,
  headerBgColor: "#ffffff",
  headerFontFamily: "INHERIT",
  companyNameFontSizePx: 20,
  taglineFontSizePx: 11,
  regIdsColor: "#64748b",
  regIdsFontSizePx: 9.5,
  contactFontSizePx: 9.5,
  showLogoCaption: false,
  logoCaptionText: "",
  logoCaptionUseCompanyColors: true,
  logoCaptionColor: DEFAULT_COMPANY_NAME_COLOR,
  logoCaptionFontSizePx: 13,
  logoCaptionWeight: "SEMIBOLD",

  contactPlacement: "BESIDE_HEADER",
  contactStripAlign: "SPREAD",
  contactTextColor: "#475569",
  showContactIcons: true,
  contactIconColorMode: "ACCENT",
  contactIconColor: "#0ea5e9",
  contactIconSizePx: 12,

  footerMode: "DESIGNED",
  footerBannerUrl: null,
  footerBannerHeightPx: 75,
  footerBannerFit: "CONTAIN",
  footerBannerSpan: "WITHIN_MARGINS",
  footerBannerAlign: "CENTER",
  preprintedBottomMarginMm: 30,
  footerLayout: "SPLIT_TWO_COL",
  showAddressInFooter: true,
  showContactInFooter: true,
  showRegIdsInFooter: true,
  showWebsiteInFooter: true,
  showPageNumbers: true,
  showFooterDivider: true,
  footerDividerStyle: "SOLID",
  footerDivider: DEFAULT_DIVIDER_COLOR_CONFIG,
  showFooterNote: true,
  customFooterNote:
    "This is an official document issued by the Human Resources Department.",
  footerNoteColor: "#94a3b8",
  footerNoteItalic: true,
  footerBgColor: "#f8fafc",
  footerFontFamily: "INHERIT",
  footerTextColor: "#475569",
  footerLabelColor: "#334155",
  footerFontSizePx: 9,

  fontFamily: "GEORGIA",
  bodyFontSizePt: 10.5,
  lineHeight: 1.6,
  textAlign: "justify",
  pageMarginMm: 18,
  pageBorderStyle: "NONE",
  primaryColor: "#312e81",
  secondaryColor: "#4f46e5",
  headingColor: "#0f172a",
  bodyTextColor: "#1e293b",
  pageBgColor: "#ffffff",
  bodyBgColor: "transparent",

  showWatermark: true,
  watermarkMode: "ORG_LOGO",
  watermarkImageUrl: null,
  watermarkText: "CONFIDENTIAL",
  watermarkOpacity: 0.05,
  watermarkSizePx: 260,

  showRefAndDateBar: true,
  signatoryName: "Authorized Signatory",
  signatoryDesignation: "Head — Human Resources & Operations",
  signatoryDepartment: "Human Resources",
  signatureImageUrl: null,
  showStamp: true,
  stampImageUrl: null,
  showSignatoryBlock: true,
  showForCompanyLine: true,
  showSignatureImage: true,
  showSignatoryName: true,
  showSignatoryDesignation: true,
  signatureLibrary: [],
  stampLibrary: [],
  activeSignatureId: null,
  activeStampId: null,
  signAreaHeightPx: 60,
  signaturePlacement: DEFAULT_SIGNATURE_PLACEMENT,
  stampPlacement: DEFAULT_STAMP_PLACEMENT,
};

export const LETTERHEAD_FONT_OPTIONS: Array<{
  key: LetterheadFontKey;
  label: string;
  cssStack: string;
}> = [
  {
    key: "GEORGIA",
    label: "Georgia (Executive Serif)",
    cssStack: "Georgia, 'Times New Roman', serif",
  },
  {
    key: "TIMES",
    label: "Times New Roman (Legal Classic)",
    cssStack: "'Times New Roman', Times, serif",
  },
  {
    key: "INTER",
    label: "Inter / Modern Sans-Serif",
    cssStack: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  {
    key: "LORA",
    label: "Palatino / Editorial Serif",
    cssStack: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
  },
  {
    key: "MERRIWEATHER",
    label: "Garamond / Formal Charter",
    cssStack: "Garamond, Baskerville, 'Times New Roman', serif",
  },
  {
    key: "ROBOTO",
    label: "Helvetica / Clean Corporate",
    cssStack: "'Helvetica Neue', Arial, Helvetica, sans-serif",
  },
  {
    key: "MONO",
    label: "Courier / Typewriter Legal",
    cssStack: "'Courier New', Courier, monospace",
  },
];

export function getLetterheadFontStack(key: LetterheadFontKey): string {
  return (
    LETTERHEAD_FONT_OPTIONS.find((f) => f.key === key)?.cssStack ||
    LETTERHEAD_FONT_OPTIONS[0].cssStack
  );
}

/** Returns a font stack for a header/footer section, or undefined to inherit the body font. */
export function getSectionFontStack(
  key: SectionFontKey | undefined
): string | undefined {
  if (!key || key === "INHERIT") return undefined;
  return getLetterheadFontStack(key);
}

export function resolveContactIconColor(lh: LetterheadConfig): string {
  if (lh.contactIconColorMode === "PRIMARY") return lh.primaryColor;
  if (lh.contactIconColorMode === "CUSTOM") {
    return lh.contactIconColor || lh.secondaryColor;
  }
  return lh.secondaryColor;
}

export interface LetterheadContactItem {
  kind: "ADDRESS" | "PHONE" | "WEBSITE" | "EMAIL";
  text: string;
}

/** Ordered contact items for the header contact strip (Address → Phone → Website → Email). */
export function getLetterheadContactItems(
  lh: LetterheadConfig
): LetterheadContactItem[] {
  const items: LetterheadContactItem[] = [];
  if (lh.registeredAddress) {
    items.push({ kind: "ADDRESS", text: lh.registeredAddress });
  }
  const phoneText = [lh.phone, lh.altPhone].filter(Boolean).join(" / ");
  if (phoneText) items.push({ kind: "PHONE", text: phoneText });
  if (lh.website) items.push({ kind: "WEBSITE", text: lh.website });
  if (lh.email) items.push({ kind: "EMAIL", text: lh.email });
  return items;
}

/** Inline SVG strings (Lucide-compatible paths) used in the standalone vault HTML export. */
export const CONTACT_ICON_SVG_PATHS: Record<LetterheadContactItem["kind"], string> = {
  ADDRESS:
    '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  PHONE:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  WEBSITE:
    '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  EMAIL:
    '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
};

/**
 * Prints a rendered letterhead sheet element as an exact A4 portrait PDF page
 * (210mm × 297mm, zero browser margins) through an isolated print frame, so the
 * workspace sidebar / editor panels never leak into the saved PDF.
 */
export function printLetterheadSheetAsA4(
  sheetEl: HTMLElement | null,
  documentTitle: string
): void {
  if (typeof window === "undefined" || !sheetEl) {
    if (typeof window !== "undefined") window.print();
    return;
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
    visibility: "hidden",
  });
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  const headStyles = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style')
  )
    .map((n) => n.outerHTML)
    .join("\n");

  const safeTitle = (documentTitle || "Document")
    .replace(/[<>&"]/g, "")
    .slice(0, 120);

  frameDoc.open();
  frameDoc.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<base href="${window.location.origin}/" />
<title>${safeTitle}</title>
${headStyles}
<style>
  @page { size: A4 portrait; margin: 0; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    width: 210mm;
  }
  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .no-print {
    display: none !important;
  }
  .a4-print-root > * {
    width: 210mm !important;
    max-width: 210mm !important;
    margin: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    box-sizing: border-box !important;
  }
  .a4-print-root .letterhead-pages {
    display: block !important;
    gap: 0 !important;
  }
  .a4-print-root .letterhead-print-sheet {
    width: 210mm !important;
    height: 297mm !important;
    min-height: 297mm !important;
    max-height: 297mm !important;
    margin: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    break-after: page;
    page-break-after: always;
  }
  .a4-print-root .letterhead-print-sheet:last-child {
    break-after: auto;
    page-break-after: auto;
  }
</style>
</head>
<body>
  <div class="a4-print-root">${sheetEl.outerHTML}</div>
</body>
</html>`);
  frameDoc.close();

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      frameWin.focus();
      frameWin.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };

  iframe.onload = () => setTimeout(triggerPrint, 150);
  // Fallback in case onload already fired / stylesheets are cached.
  setTimeout(triggerPrint, 900);
}

export const LETTERHEAD_COLOR_PRESETS: Array<{
  id: string;
  label: string;
  primary: string;
  secondary: string;
  heading: string;
  body: string;
  footerBg: string;
}> = [
  {
    id: "royal_indigo",
    label: "Royal Indigo",
    primary: "#312e81",
    secondary: "#4f46e5",
    heading: "#0f172a",
    body: "#1e293b",
    footerBg: "#f8fafc",
  },
  {
    id: "slate_executive",
    label: "Slate Executive",
    primary: "#0f172a",
    secondary: "#475569",
    heading: "#0f172a",
    body: "#1e293b",
    footerBg: "#f8fafc",
  },
  {
    id: "emerald_trust",
    label: "Emerald Corporate",
    primary: "#065f46",
    secondary: "#059669",
    heading: "#064e3b",
    body: "#1e293b",
    footerBg: "#f0fdf4",
  },
  {
    id: "crimson_legal",
    label: "Burgundy Legal",
    primary: "#7f1d1d",
    secondary: "#b91c1c",
    heading: "#111827",
    body: "#1f2937",
    footerBg: "#fef2f2",
  },
  {
    id: "navy_gold",
    label: "Navy & Gold Crest",
    primary: "#1e3a8a",
    secondary: "#b45309",
    heading: "#0f172a",
    body: "#1e293b",
    footerBg: "#fffbeb",
  },
  {
    id: "teal_modern",
    label: "Teal Modern",
    primary: "#115e59",
    secondary: "#0d9488",
    heading: "#0f172a",
    body: "#1e293b",
    footerBg: "#f0fdfa",
  },
];

export function parseLetterheadConfig(
  rawJson?: string | null,
  org?: Partial<OrganizationIdentity>
): LetterheadConfig {
  let parsed: Partial<LetterheadConfig> = {};
  if (rawJson) {
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      parsed = {};
    }
  }
  const merged: LetterheadConfig = {
    ...DEFAULT_LETTERHEAD_CONFIG,
    ...parsed,
    companyNameColor: normalizeTextColorConfig(
      parsed.companyNameColor,
      DEFAULT_COMPANY_NAME_COLOR
    ),
    taglineColor: normalizeTextColorConfig(
      parsed.taglineColor,
      DEFAULT_TAGLINE_COLOR
    ),
    logoCaptionColor: normalizeTextColorConfig(
      parsed.logoCaptionColor,
      DEFAULT_COMPANY_NAME_COLOR
    ),
    headerDivider: {
      ...DEFAULT_DIVIDER_COLOR_CONFIG,
      ...(parsed.headerDivider || {}),
    },
    footerDivider: {
      ...DEFAULT_DIVIDER_COLOR_CONFIG,
      ...(parsed.footerDivider || {}),
    },
  };

  merged.signatureLibrary = Array.isArray(parsed.signatureLibrary)
    ? parsed.signatureLibrary.filter((x) => x && x.url)
    : [];
  merged.stampLibrary = Array.isArray(parsed.stampLibrary)
    ? parsed.stampLibrary.filter((x) => x && x.url)
    : [];
  if (merged.signatureLibrary.length === 0 && merged.signatureImageUrl) {
    merged.signatureLibrary = [
      { id: "sig_legacy", label: "Signature 1", url: merged.signatureImageUrl },
    ];
    merged.activeSignatureId = merged.activeSignatureId || "sig_legacy";
  }
  if (merged.stampLibrary.length === 0 && merged.stampImageUrl) {
    merged.stampLibrary = [
      { id: "stamp_legacy", label: "Stamp 1", url: merged.stampImageUrl },
    ];
    merged.activeStampId = merged.activeStampId || "stamp_legacy";
  }
  merged.signaturePlacement = normalizePlacement(
    parsed.signaturePlacement,
    DEFAULT_SIGNATURE_PLACEMENT
  );
  merged.stampPlacement = normalizePlacement(
    parsed.stampPlacement,
    DEFAULT_STAMP_PLACEMENT
  );
  // Ensure every library asset carries its own normalized independent placement
  const activeSig =
    merged.signatureLibrary.find((x) => x.id === merged.activeSignatureId)?.id ||
    merged.signatureLibrary[0]?.id ||
    null;
  merged.signatureLibrary = merged.signatureLibrary.map((it) => ({
    ...it,
    placement: it.placement
      ? normalizePlacement(it.placement, DEFAULT_SIGNATURE_PLACEMENT)
      : it.id === activeSig
      ? fitPlacementToRatio(
          { ...merged.signaturePlacement },
          getAssetRatio(it)
        )
      : fitPlacementToRatio(
          { ...DEFAULT_SIGNATURE_PLACEMENT },
          getAssetRatio(it)
        ),
  }));
  const activeSt =
    merged.stampLibrary.find((x) => x.id === merged.activeStampId)?.id ||
    merged.stampLibrary[0]?.id ||
    null;
  merged.stampLibrary = merged.stampLibrary.map((it) => ({
    ...it,
    placement: it.placement
      ? normalizePlacement(it.placement, DEFAULT_STAMP_PLACEMENT)
      : it.id === activeSt
      ? fitPlacementToRatio({ ...merged.stampPlacement }, getAssetRatio(it))
      : fitPlacementToRatio({ ...DEFAULT_STAMP_PLACEMENT }, getAssetRatio(it)),
  }));
  merged.signAreaHeightPx = Math.max(
    30,
    Math.min(200, Number(parsed.signAreaHeightPx) || 60)
  );

  if (org && merged.useOrgDefaults) {
    if (org.companyName) merged.companyName = org.companyName;
    if (org.companyTagline !== undefined && org.companyTagline !== "") {
      merged.tagline = org.companyTagline;
    }
    if (org.companyAddress) merged.registeredAddress = org.companyAddress;
    const contacts = Array.isArray(org.companyContacts) ? org.companyContacts : [];
    const primaryContact = contacts.find((c) => c.isPrimary) || contacts[0];
    const resolvedEmail =
      org.companyEmail ||
      primaryContact?.email ||
      contacts.find((c) => c.email)?.email ||
      "";
    const resolvedPhone =
      org.companyPhone ||
      primaryContact?.phone ||
      contacts.find((c) => c.phone)?.phone ||
      "";
    if (resolvedEmail) merged.email = resolvedEmail;
    if (resolvedPhone) merged.phone = resolvedPhone;
    if (org.companyWebsite) merged.website = org.companyWebsite;
    if (org.companyGstin) {
      merged.gstin = org.companyGstin;
    } else if (org.companyTaxId && !parsed.gstin) {
      merged.gstin = org.companyTaxId;
    }
    if (org.companyTan) merged.tin = org.companyTan;
    if (org.companyCin) merged.cin = org.companyCin;
    const resolvedPan =
      String(org.companyPan || "").trim().toUpperCase() ||
      derivePanFromGstin(org.companyGstin || merged.gstin);
    if (resolvedPan) merged.pan = resolvedPan;
  }

  if (org && merged.syncOrgBrandColors) {
    if (org.companyNameColor) {
      merged.companyNameColor = normalizeTextColorConfig(
        org.companyNameColor,
        DEFAULT_COMPANY_NAME_COLOR
      );
    }
    if (org.taglineColor) {
      merged.taglineColor = normalizeTextColorConfig(
        org.taglineColor,
        DEFAULT_TAGLINE_COLOR
      );
    }
  }

  return merged;
}

export interface RecipientProfile {
  key: string; // "emp:<id>" or "user:<id>"
  employeeId: string | null;
  userId: string | null;
  empCode: string;
  name: string;
  firstName: string;
  lastName: string;
  role: string;
  roleLabel: string;
  gender: string;
  maritalStatus: string;
  designation: string;
  department: string;
  employeeType: string;
  workType: string;
  shiftName: string;
  workLocation: string;
  managerName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  country: string;
  zip: string;
  dob: string;
  qualification: string;
  experience: string;
  joinDate: string;
  contractEndDate: string;
  monthlySalary: number;
  basicSalary: number;
  hraSalary: number;
  specialAllowance: number;
  panNumber: string;
}

export interface TemplateCustomField {
  key: string;
  label: string;
  placeholder?: string;
  type?: "text" | "date" | "number" | "textarea";
  defaultValue?: string;
}

export type HeadingPosition = "TOP" | "AFTER_RECIPIENT" | "HIDDEN";
export type HeadingUnderline = "NONE" | "TEXT" | "BORDER" | "DOUBLE";
export type HeadingAlign = "LEFT" | "CENTER" | "RIGHT";
export type HeadingCase = "UPPER" | "TITLE" | "AS_TYPED";

/** Per-template styling of the "Letterhead Document Heading". */
export interface TemplateHeadingStyle {
  position: HeadingPosition;
  align: HeadingAlign;
  bold: boolean;
  italic: boolean;
  textCase: HeadingCase;
  letterSpacingEm: number;
  fontSizePt: number;
  /** Empty = use letterhead heading color. */
  color: string;
  underline: HeadingUnderline;
  /** Empty = use letterhead accent (secondary) color. */
  underlineColor: string;
  underlineThicknessPx: number;
  /** Extra space above/below the heading in px. */
  spacingPx: number;
}

export const DEFAULT_HEADING_STYLE: TemplateHeadingStyle = {
  position: "TOP",
  align: "CENTER",
  bold: true,
  italic: false,
  textCase: "UPPER",
  letterSpacingEm: 0.05,
  fontSizePt: 13,
  color: "",
  underline: "BORDER",
  underlineColor: "",
  underlineThicknessPx: 2,
  spacingPx: 6,
};

export function normalizeHeadingStyle(
  raw?: Partial<TemplateHeadingStyle> | null
): TemplateHeadingStyle {
  const s = { ...DEFAULT_HEADING_STYLE, ...(raw || {}) };
  return {
    ...s,
    fontSizePt: Math.min(28, Math.max(8, Number(s.fontSizePt) || 13)),
    letterSpacingEm: Math.min(0.4, Math.max(0, Number(s.letterSpacingEm) || 0)),
    underlineThicknessPx: Math.min(
      6,
      Math.max(1, Number(s.underlineThicknessPx) || 2)
    ),
    spacingPx: Math.min(40, Math.max(0, Number(s.spacingPx) || 0)),
  };
}

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/(^|[\s\-/(&])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}

/** Resolves final heading text + kebab-case CSS for wrapper and text span. */
export function getHeadingRender(
  title: string,
  rawStyle: Partial<TemplateHeadingStyle> | null | undefined,
  lh: Pick<LetterheadConfig, "headingColor" | "secondaryColor">
): {
  text: string;
  wrapper: Record<string, string>;
  span: Record<string, string>;
} {
  const s = normalizeHeadingStyle(rawStyle);
  const text =
    s.textCase === "UPPER"
      ? title.toUpperCase()
      : s.textCase === "TITLE"
      ? toTitleCase(title)
      : title;
  const ulColor = sanitizeCssColor(s.underlineColor) || lh.secondaryColor;
  const txtColor = sanitizeCssColor(s.color) || lh.headingColor;
  const span: Record<string, string> = {
    display: "inline-block",
    color: txtColor,
    "font-size": `${s.fontSizePt}pt`,
    "font-weight": s.bold ? "800" : "500",
    "font-style": s.italic ? "italic" : "normal",
    "letter-spacing": `${s.letterSpacingEm}em`,
    "line-height": "1.35",
  };
  if (s.underline === "TEXT") {
    span["text-decoration"] = "underline";
    span["text-decoration-color"] = ulColor;
    span["text-decoration-thickness"] = `${s.underlineThicknessPx}px`;
    span["text-underline-offset"] = "3px";
  } else if (s.underline === "BORDER") {
    span["border-bottom"] = `${s.underlineThicknessPx}px solid ${ulColor}`;
    span["padding-bottom"] = "3px";
  } else if (s.underline === "DOUBLE") {
    span["border-bottom"] = `${Math.max(3, s.underlineThicknessPx + 1)}px double ${ulColor}`;
    span["padding-bottom"] = "3px";
  }
  const wrapper: Record<string, string> = {
    "text-align": s.align === "LEFT" ? "left" : s.align === "RIGHT" ? "right" : "center",
    "padding-top": `${s.spacingPx}px`,
    "padding-bottom": `${s.spacingPx}px`,
  };
  return { text, wrapper, span };
}

export function resolveRefDateVisibility(
  lh: Pick<LetterheadConfig, "showRefAndDateBar" | "showRefNumber" | "showIssueDate">
): { showRef: boolean; showDate: boolean } {
  const legacy = lh.showRefAndDateBar !== false;
  return {
    showRef: lh.showRefNumber ?? legacy,
    showDate: lh.showIssueDate ?? legacy,
  };
}

/** Auto reference number: PREFIX/YEAR/CODE (year taken from the issue date). */
export function buildAutoRefNumber(
  prefix: string | undefined,
  issueDate: string,
  code: string | undefined
): string {
  const y = /^\d{4}/.test(issueDate || "")
    ? issueDate.slice(0, 4)
    : String(new Date().getFullYear());
  return `${(prefix || "HR/DOC").trim()}/${y}/${(code || "001").trim()}`;
}

export interface LetterheadTemplateItem {
  id: string;
  name: string;
  description?: string;
  organizationId?: string | null;
  isDefault: boolean;
  isActiveOrgDefault?: boolean;
  config: LetterheadConfig;
  updatedAt?: string;
}

export function resolveDefaultLetterheadItem<
  T extends { id: string; isDefault: boolean; organizationId?: string | null }
>(templates: T[], activeOrgId?: string | null): T | undefined {
  if (!Array.isArray(templates) || templates.length === 0) return undefined;
  const cleanOrgId = (activeOrgId || "").trim();
  if (cleanOrgId) {
    const orgDefault = templates.find(
      (t) => t.organizationId === cleanOrgId && t.isDefault
    );
    if (orgDefault) return orgDefault;
    const anyTaggedToOrg = templates.find(
      (t) => t.organizationId === cleanOrgId
    );
    if (anyTaggedToOrg) return anyTaggedToOrg;
  }
  const globalDefault = templates.find((t) => !t.organizationId && t.isDefault);
  if (globalDefault) return globalDefault;
  return templates.find((t) => t.isDefault) || templates[0];
}

export interface DocumentTemplate {
  id: string;
  name: string;
  badge: string;
  vaultCategory: DocumentCategoryKey;
  documentTitle: string;
  subjectLine: string;
  refPrefix: string;
  showRecipientBlock: boolean;
  showCandidateAcceptance: boolean;
  acceptanceLabel?: string;
  /** Allows the recipient (in My Documents & NDA) to electronically sign "Accepted & Signed By Recipient". */
  allowRecipientESign?: boolean;
  /** Optional list of role codes allowed to e-sign; empty/undefined = any role with E-Sign permission. */
  allowedESignRoles?: string[];
  headingStyle?: TemplateHeadingStyle;
  /** Optional saved letterhead template ID; empty/undefined = Organization Default Letterhead. */
  letterheadId?: string;
  /** Per-template: false hides the company signatory block (overrides letterhead). */
  showSignatoryBlock?: boolean;
  /** Per-template signature / stamp choice ("" = letterhead default, "__NONE__" = none). */
  signatureId?: string;
  stampId?: string;
  customFields: TemplateCustomField[];
  body: string;
  isSystem: boolean;
  updatedAt?: string;
}

export interface GenderPronounMap {
  resolvedGender: "MALE" | "FEMALE" | "NEUTRAL";
  honorific: string;
  mr_ms: string;
  he_she: string;
  He_She: string;
  him_her: string;
  Him_Her: string;
  his_her: string;
  His_Her: string;
  his_hers: string;
  His_Hers: string;
  himself_herself: string;
  he_is: string;
  He_Is: string;
  he_has: string;
  He_Has: string;
  he_was: string;
  He_Was: string;
  son_daughter: string;
}

export function resolveGenderPronouns(
  rawGender?: string | null,
  overrideMode: GenderPronounMode = "AUTO",
  maritalStatus?: string | null,
  femaleMaritalOverride: FemaleMaritalMode = "AUTO"
): GenderPronounMap {
  let g: "MALE" | "FEMALE" | "NEUTRAL" = "NEUTRAL";
  if (overrideMode !== "AUTO") {
    g = overrideMode;
  } else {
    const norm = (rawGender || "").trim().toLowerCase();
    if (norm === "male" || norm === "m" || norm === "man" || norm === "boy") {
      g = "MALE";
    } else if (
      norm === "female" ||
      norm === "f" ||
      norm === "woman" ||
      norm === "girl"
    ) {
      g = "FEMALE";
    } else {
      g = "NEUTRAL";
    }
  }

  if (g === "MALE") {
    return {
      resolvedGender: "MALE",
      honorific: "Mr.",
      mr_ms: "Mr.",
      he_she: "he",
      He_She: "He",
      him_her: "him",
      Him_Her: "Him",
      his_her: "his",
      His_Her: "His",
      his_hers: "his",
      His_Hers: "His",
      himself_herself: "himself",
      he_is: "he is",
      He_Is: "He is",
      he_has: "he has",
      He_Has: "He has",
      he_was: "he was",
      He_Was: "He was",
      son_daughter: "S/o",
    };
  }

  if (g === "FEMALE") {
    const married =
      femaleMaritalOverride === "MARRIED"
        ? true
        : femaleMaritalOverride === "UNMARRIED"
        ? false
        : (maritalStatus || "").trim().toLowerCase() === "married";
    const hon = married ? "Mrs." : "Miss";
    return {
      resolvedGender: "FEMALE",
      honorific: hon,
      mr_ms: hon,
      he_she: "she",
      He_She: "She",
      him_her: "her",
      Him_Her: "Her",
      his_her: "her",
      His_Her: "Her",
      his_hers: "hers",
      His_Hers: "Hers",
      himself_herself: "herself",
      he_is: "she is",
      He_Is: "She is",
      he_has: "she has",
      He_Has: "She has",
      he_was: "she was",
      He_Was: "She was",
      son_daughter: "D/o",
    };
  }

  return {
    resolvedGender: "NEUTRAL",
    honorific: "Mx.",
    mr_ms: "Mx.",
    he_she: "they",
    He_She: "They",
    him_her: "them",
    Him_Her: "Them",
    his_her: "their",
    His_Her: "Their",
    his_hers: "theirs",
    His_Hers: "Theirs",
    himself_herself: "themselves",
    he_is: "they are",
    He_Is: "They are",
    he_has: "they have",
    He_Has: "They have",
    he_was: "they were",
    He_Was: "They were",
    son_daughter: "C/o",
  };
}

export function formatIndianCurrency(amount: number): string {
  if (!Number.isFinite(amount)) return "₹0";
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function formatReadableDate(isoOrRaw?: string | null): string {
  if (!isoOrRaw) return "";
  const trimmed = isoOrRaw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      });
    }
  }
  return trimmed;
}

export const TEMPLATE_PLACEHOLDER_GROUPS: Array<{
  group: string;
  tokens: Array<{ token: string; desc: string }>;
}> = [
  {
    group: "Person & Role Profile",
    tokens: [
      { token: "{{full_name}}", desc: "Full Name" },
      { token: "{{first_name}}", desc: "First Name" },
      { token: "{{last_name}}", desc: "Last Name" },
      { token: "{{emp_code}}", desc: "Employee Code" },
      { token: "{{role}}", desc: "Assigned Role" },
      { token: "{{designation}}", desc: "Designation / Title" },
      { token: "{{department}}", desc: "Department" },
      { token: "{{employee_type}}", desc: "Employment Type" },
      { token: "{{work_type}}", desc: "Work Type (On-Site/Remote)" },
      { token: "{{work_location}}", desc: "Work Location" },
      { token: "{{reporting_manager}}", desc: "Reporting Manager" },
      { token: "{{join_date}}", desc: "Joining Date" },
      { token: "{{email}}", desc: "Email Address" },
      { token: "{{phone}}", desc: "Phone Number" },
      { token: "{{full_address}}", desc: "Residential Address" },
      { token: "{{qualification}}", desc: "Qualification" },
      { token: "{{marital_status}}", desc: "Marital Status" },
      { token: "{{pan_number}}", desc: "PAN Number" },
    ],
  },
  {
    group: "Compensation",
    tokens: [
      { token: "{{monthly_salary}}", desc: "Monthly Gross Salary" },
      { token: "{{annual_ctc}}", desc: "Annual CTC (12x Monthly)" },
      { token: "{{basic_salary}}", desc: "Basic Salary" },
      { token: "{{hra_salary}}", desc: "HRA Component" },
      { token: "{{special_allowance}}", desc: "Special Allowance" },
    ],
  },
  {
    group: "Smart Gender & Sentence Pronouns",
    tokens: [
      { token: "{{honorific}}", desc: "Mr. / Mrs. / Miss / Mx." },
      { token: "{{he_she}}", desc: "he / she / they" },
      { token: "{{He_She}}", desc: "He / She / They" },
      { token: "{{him_her}}", desc: "him / her / them" },
      { token: "{{his_her}}", desc: "his / her / their" },
      { token: "{{His_Her}}", desc: "His / Her / Their" },
      { token: "{{himself_herself}}", desc: "himself / herself / themselves" },
      { token: "{{he_is}}", desc: "he is / she is / they are" },
      { token: "{{He_Is}}", desc: "He is / She is / They are" },
      { token: "{{he_has}}", desc: "he has / she has / they have" },
      { token: "{{He_Has}}", desc: "He has / She has / They have" },
      { token: "{{he_was}}", desc: "he was / she was / they were" },
      { token: "{{He_Was}}", desc: "He was / She was / They were" },
    ],
  },
  {
    group: "Company & Letterhead",
    tokens: [
      { token: "{{company_name}}", desc: "Company Name" },
      { token: "{{company_address}}", desc: "Registered Address" },
      { token: "{{company_email}}", desc: "Company Email" },
      { token: "{{company_phone}}", desc: "Company Phone" },
      { token: "{{company_website}}", desc: "Website" },
      { token: "{{cin}}", desc: "CIN" },
      { token: "{{gstin}}", desc: "GSTIN" },
      { token: "{{jurisdiction_city}}", desc: "Jurisdiction City" },
      { token: "{{issue_date}}", desc: "Document Issue Date" },
      { token: "{{ref_number}}", desc: "Reference Number" },
      { token: "{{signatory_name}}", desc: "Signatory Name" },
      { token: "{{signatory_designation}}", desc: "Signatory Designation" },
    ],
  },
];

export const DEFAULT_DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: "tpl_nda",
    name: "Non-Disclosure Agreement (NDA)",
    badge: "Legal & NDA",
    vaultCategory: "NDA_AGREEMENT",
    documentTitle: "EMPLOYEE NON-DISCLOSURE & CONFIDENTIALITY AGREEMENT",
    subjectLine: "Confidentiality, Intellectual Property & Data Protection Undertaking",
    refPrefix: "HR/NDA",
    showRecipientBlock: true,
    showCandidateAcceptance: true,
    allowRecipientESign: true,
    acceptanceLabel: "Employee / Recipient Signature & Acceptance",
    customFields: [
      {
        key: "effective_date",
        label: "Effective Agreement Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "confidentiality_term_years",
        label: "Post-Employment Survival Period (Years)",
        type: "number",
        defaultValue: "3",
      },
    ],
    body: `This Non-Disclosure & Confidentiality Agreement ("Agreement") is entered into on {{effective_date}} by and between **{{company_name}}**, having its registered office at {{company_address}} (hereinafter referred to as the "Company"), and **{{honorific}} {{full_name}}** (Employee / Role ID: {{emp_code}}, Role: {{role}}), residing at {{full_address}} (hereinafter referred to as the "Recipient").

1. **Appointment Context**: In connection with {{honorific}} {{last_name}}'s engagement with the Company as **{{designation}}** in the **{{department}}** department, {{he_she}} will have access to proprietary business, technical, financial, client, source-code, and operational data ("Confidential Information").

2. **Non-Disclosure Undertaking**: {{He_She}} strictly agrees that during {{his_her}} tenure with the Company and for a period of **{{confidentiality_term_years}} years** thereafter, {{he_she}} shall hold all Confidential Information in strict trust and confidence, and shall not disclose, publish, copy, or transmit any Confidential Information to any unauthorized third party without prior written consent of the Company.

3. **Ownership & Intellectual Property**: All work products, software, designs, documentation, reports, inventions, and trade secrets conceived or developed by {{him_her}} either alone or jointly during the course of {{his_her}} duties shall remain the sole and exclusive property of **{{company_name}}**.

4. **Return of Company Assets & Records**: Upon cessation of {{his_her}} engagement or whenever requested by management, {{he_she}} shall immediately return all company hardware, credentials, documents, digital files, and notes in {{his_her}} possession without retaining any copies.

5. **Governing Law & Jurisdiction**: This Agreement shall be governed by the laws of India, and courts in **{{jurisdiction_city}}** shall have exclusive jurisdiction over any dispute arising hereunder.

IN WITNESS WHEREOF, {{honorific}} {{full_name}} has read, understood, and voluntarily executed this Agreement on {{issue_date}}.`,
    isSystem: true,
  },
  {
    id: "tpl_offer",
    name: "Employment Offer Letter",
    badge: "Offer & Joining",
    vaultCategory: "OFFER_CONTRACT",
    documentTitle: "OFFER OF EMPLOYMENT",
    subjectLine: "Offer for the Position of {{designation}} — {{department}}",
    refPrefix: "HR/OFR",
    showRecipientBlock: true,
    showCandidateAcceptance: true,
    allowRecipientESign: true,
    acceptanceLabel: "Candidate Acceptance Signature & Date",
    customFields: [
      {
        key: "expected_joining_date",
        label: "Expected Date of Joining",
        type: "date",
        defaultValue: "",
      },
      {
        key: "probation_months",
        label: "Probation Period (Months)",
        type: "number",
        defaultValue: "3",
      },
      {
        key: "notice_period_days",
        label: "Notice Period (Days)",
        type: "number",
        defaultValue: "30",
      },
      {
        key: "offer_expiry_date",
        label: "Offer Acceptance Deadline",
        type: "date",
        defaultValue: "",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

Congratulations! Following our evaluation and interviews, we are delighted to offer you the position of **{{designation}}** in the **{{department}}** department at **{{company_name}}** ({{work_type}} — {{work_location}}).

1. **Commencement of Employment**: Your expected date of joining is **{{expected_joining_date}}**. You will report directly to **{{reporting_manager}}** or such other person nominated by Management.

2. **Compensation & Annual CTC**: Your total gross monthly remuneration will be **{{monthly_salary}}** (Annual Cost to Company of **{{annual_ctc}}**), structured as Basic: {{basic_salary}}, HRA: {{hra_salary}}, and Special Allowance: {{special_allowance}}, subject to applicable statutory and tax deductions.

3. **Probation & Confirmation**: You will initially serve a probationary period of **{{probation_months}} months** from your joining date. Upon satisfactory performance, {{his_her}} services will be confirmed in writing.

4. **Notice Period**: Post-confirmation, either party may terminate this employment by serving **{{notice_period_days}} days** written notice or salary in lieu thereof, at the sole discretion of the Company.

5. **Policies & Confidentiality**: During your employment, you will be governed by the Organization Policies, Leave & Attendance Rules, and Non-Disclosure obligations of **{{company_name}}**.

Kindly sign and return a duplicate copy of this Offer Letter on or before **{{offer_expiry_date}}** as a token of your acceptance. We look forward to welcoming you to our team!`,
    isSystem: true,
  },
  {
    id: "tpl_joining",
    name: "Appointment / Joining Letter",
    badge: "Offer & Joining",
    vaultCategory: "OFFER_CONTRACT",
    documentTitle: "LETTER OF APPOINTMENT & JOINING CONFIRMATION",
    subjectLine: "Appointment as {{designation}} ({{emp_code}})",
    refPrefix: "HR/APT",
    showRecipientBlock: true,
    showCandidateAcceptance: true,
    allowRecipientESign: true,
    acceptanceLabel: "Employee Signature & Joining Acceptance",
    customFields: [
      {
        key: "probation_months",
        label: "Probation Period (Months)",
        type: "number",
        defaultValue: "3",
      },
      {
        key: "notice_period_days",
        label: "Notice Period (Days)",
        type: "number",
        defaultValue: "30",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

We are pleased to formally appoint you as **{{designation}}** in the **{{department}}** department (Role: **{{role}}**, Employee Code: **{{emp_code}}**) at **{{company_name}}**, effective **{{join_date}}**.

1. **Place of Posting & Shift**: Your primary work arrangement is **{{work_type}}** based at **{{work_location}}** under **{{shift_name}}**. The Company reserves the right to transfer {{his_her}} services to any branch, project, or affiliate based on business needs.

2. **Remuneration Package**: You will receive a monthly gross compensation of **{{monthly_salary}}** (**{{annual_ctc}}** per annum), comprising Basic Pay of {{basic_salary}}, HRA of {{hra_salary}}, and Special Allowance of {{special_allowance}}, payable monthly in arrears subject to PF, PT, and Income Tax (TDS) rules.

3. **Probation & Performance**: You shall be on probation for **{{probation_months}} months** from {{join_date}}. During probation, {{he_she}} is expected to uphold the highest standards of professional conduct, punctuality, and deliverables.

4. **Separation & Notice**: Either party may terminate this appointment after confirmation by giving **{{notice_period_days}} days** prior written notice, subject to full handover of company assets and responsibilities.

We welcome {{honorific}} {{last_name}} to **{{company_name}}** and wish {{him_her}} a rewarding and successful career ahead.`,
    isSystem: true,
  },
  {
    id: "tpl_intern_joining",
    name: "Internship Joining Letter",
    badge: "Internship",
    vaultCategory: "OFFER_CONTRACT",
    documentTitle: "INTERNSHIP OFFER & JOINING LETTER",
    subjectLine: "Engagement as Intern — {{department}} Department",
    refPrefix: "HR/INT-JOIN",
    showRecipientBlock: true,
    showCandidateAcceptance: true,
    allowRecipientESign: true,
    acceptanceLabel: "Intern Acceptance Signature & Date",
    customFields: [
      {
        key: "internship_start_date",
        label: "Internship Start Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "internship_end_date",
        label: "Internship End Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "internship_duration",
        label: "Internship Duration",
        type: "text",
        defaultValue: "6 Months",
      },
      {
        key: "monthly_stipend",
        label: "Monthly Stipend",
        type: "text",
        defaultValue: "₹15,000",
      },
      {
        key: "mentor_name",
        label: "Assigned Mentor / Supervisor",
        type: "text",
        defaultValue: "Department Lead",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

We are excited to welcome you as an **Intern ({{designation}})** in the **{{department}}** department at **{{company_name}}** for a duration of **{{internship_duration}}**, commencing from **{{internship_start_date}}** to **{{internship_end_date}}**.

1. **Supervision & Learning Scope**: During your internship, you will be mentored by **{{mentor_name}}** ({{work_type}} — {{work_location}}). {{He_She}} will participate in live project assignments, skill development milestones, and team workflows.

2. **Monthly Stipend**: You will be paid a consolidated monthly internship stipend of **{{monthly_stipend}}**, subject to applicable attendance norms and statutory tax deductions, if any.

3. **Code of Conduct & Confidentiality**: As an intern at **{{company_name}}**, {{he_is}} required to strictly safeguard proprietary source code, client records, and internal business documents, and abide by company working hours and IT security policies.

4. **Nature of Engagement**: This internship is an educational and professional training engagement and does not automatically constitute permanent employment, unless confirmed separately in writing upon evaluation of {{his_her}} performance.

Please sign below to confirm your acceptance of this internship engagement. We wish {{him_her}} a rich learning journey with us!`,
    isSystem: true,
  },
  {
    id: "tpl_intern_confirm",
    name: "Intern Confirmation & Completion Letter",
    badge: "Internship",
    vaultCategory: "ACADEMIC_EXP",
    documentTitle: "INTERNSHIP COMPLETION & FULL-TIME CONFIRMATION LETTER",
    subjectLine: "Successful Internship Completion & Confirmation as {{confirmed_designation}}",
    refPrefix: "HR/INT-CNF",
    showRecipientBlock: true,
    showCandidateAcceptance: true,
    allowRecipientESign: true,
    acceptanceLabel: "Employee Acceptance Signature",
    customFields: [
      {
        key: "internship_start_date",
        label: "Internship Start Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "internship_end_date",
        label: "Internship Completion Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "confirmed_designation",
        label: "Confirmed Full-Time Designation",
        type: "text",
        defaultValue: "Associate Executive",
      },
      {
        key: "confirmation_effective_date",
        label: "Full-Time Effective Date",
        type: "date",
        defaultValue: "",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

We are pleased to certify that **{{honorific}} {{full_name}}** has successfully completed {{his_her}} internship in the **{{department}}** department at **{{company_name}}** from **{{internship_start_date}}** to **{{internship_end_date}}**.

Throughout {{his_her}} internship tenure, {{he_she}} demonstrated commendable technical aptitude, initiative, ownership, and teamwork. {{He_Has}} consistently exceeded expectations on assigned deliverables.

Recognizing {{his_her}} strong performance, Management is delighted to confirm and absorb **{{honorific}} {{full_name}}** into a full-time role as **{{confirmed_designation}}** (Employee ID: **{{emp_code}}**) in the **{{department}}** department, effective **{{confirmation_effective_date}}**, at a revised monthly gross compensation of **{{monthly_salary}}** (Annual CTC: **{{annual_ctc}}**).

All other terms, benefits, leave entitlements, and company policies applicable to confirmed employees of **{{company_name}}** shall apply to {{him_her}} from the effective date.

Congratulations on this well-deserved milestone! We look forward to {{his_her}} continued growth with us.`,
    isSystem: true,
  },
  {
    id: "tpl_confirmation",
    name: "Probation Confirmation Letter",
    badge: "Offer & Joining",
    vaultCategory: "OFFER_CONTRACT",
    documentTitle: "CONFIRMATION OF PERMANENT EMPLOYMENT",
    subjectLine: "Confirmation of Services — {{honorific}} {{full_name}} ({{emp_code}})",
    refPrefix: "HR/CNF",
    showRecipientBlock: true,
    showCandidateAcceptance: false,
    customFields: [
      {
        key: "confirmation_date",
        label: "Effective Confirmation Date",
        type: "date",
        defaultValue: "",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

Consequent to the review of your performance during your probationary period since joining us on **{{join_date}}**, Management is pleased to confirm your services as **{{designation}}** in the **{{department}}** department (Employee Code: **{{emp_code}}**) with effect from **{{confirmation_date}}**.

During your probation, {{he_has}} displayed high dedication, reliability, and professional competence in discharging {{his_her}} responsibilities. Upon confirmation, {{he_is}} eligible for all standard confirmed-employee benefits and earned leave policies of **{{company_name}}**.

All other terms and conditions of your original Appointment Letter remain unchanged. We congratulate {{honorific}} {{last_name}} and wish {{him_her}} continued success at **{{company_name}}**.`,
    isSystem: true,
  },
  {
    id: "tpl_experience",
    name: "Experience Certificate",
    badge: "Exit & Relieving",
    vaultCategory: "ACADEMIC_EXP",
    documentTitle: "EXPERIENCE CERTIFICATE",
    subjectLine: "To Whomsoever It May Concern",
    refPrefix: "HR/EXP",
    showRecipientBlock: false,
    showCandidateAcceptance: false,
    customFields: [
      {
        key: "last_working_date",
        label: "Last Working Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "key_responsibilities",
        label: "Key Role Highlights (Optional)",
        type: "text",
        defaultValue: "core departmental operations, cross-functional collaboration, and timely project delivery",
      },
    ],
    body: `This is to certify that **{{honorific}} {{full_name}}** (Employee ID: **{{emp_code}}**) was employed with **{{company_name}}** from **{{join_date}}** to **{{last_working_date}}**. At the time of leaving the organization, {{he_was}} designated as **{{designation}}** in the **{{department}}** department.

During {{his_her}} tenure with us, {{he_was}} actively responsible for {{key_responsibilities}}. {{He_She}} exhibited strong professionalism, integrity, sincerity, and diligence in executing {{his_her}} duties.

{{His_Her}} conduct and performance throughout {{his_her}} association with **{{company_name}}** were found to be exemplary and highly satisfactory. {{He_She}} leaves the organization on {{his_her}} own accord, and all company dues and handovers stand cleared.

We thank {{honorific}} {{last_name}} for {{his_her}} valuable contributions and wish {{him_her}} the very best in all {{his_her}} future professional endeavors.`,
    isSystem: true,
  },
  {
    id: "tpl_relieving",
    name: "Relieving & Clearance Letter",
    badge: "Exit & Relieving",
    vaultCategory: "ACADEMIC_EXP",
    documentTitle: "RELIEVING & FULL CLEARANCE LETTER",
    subjectLine: "Acceptance of Resignation & Relieving Order — {{emp_code}}",
    refPrefix: "HR/REL",
    showRecipientBlock: true,
    showCandidateAcceptance: false,
    customFields: [
      {
        key: "resignation_date",
        label: "Resignation Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "last_working_date",
        label: "Relieving / Last Working Date",
        type: "date",
        defaultValue: "",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

With reference to your resignation submitted on **{{resignation_date}}**, we hereby inform you that your resignation has been accepted, and you stand formally relieved from your duties as **{{designation}}** in the **{{department}}** department (Employee Code: **{{emp_code}}**) with **{{company_name}}** at the close of business hours on **{{last_working_date}}**.

We confirm that {{he_has}} completed {{his_her}} knowledge transfer, returned all assigned company assets and credentials, and obtained full departmental no-dues clearance. {{His_Her}} association with the Company spanned from **{{join_date}}** to **{{last_working_date}}**.

We remind {{him_her}} that continuing confidentiality and non-disclosure obligations entered into with **{{company_name}}** remain in effect post-separation.

We sincerely appreciate the contributions made by {{honorific}} {{last_name}} during {{his_her}} tenure and wish {{him_her}} continued success in {{his_her}} future career.`,
    isSystem: true,
  },
  {
    id: "tpl_recommendation",
    name: "Letter of Recommendation (LOR)",
    badge: "Certificates",
    vaultCategory: "ACADEMIC_EXP",
    documentTitle: "LETTER OF RECOMMENDATION",
    subjectLine: "Professional Recommendation for {{honorific}} {{full_name}}",
    refPrefix: "HR/LOR",
    showRecipientBlock: false,
    showCandidateAcceptance: false,
    customFields: [
      {
        key: "association_end_date",
        label: "End Date / Present",
        type: "text",
        defaultValue: "Present",
      },
      {
        key: "notable_strengths",
        label: "Notable Strengths & Achievements",
        type: "text",
        defaultValue: "analytical problem-solving, leadership under pressure, and consistent high-quality execution",
      },
    ],
    body: `**To Whomsoever It May Concern,**

It is our distinct pleasure to strongly recommend **{{honorific}} {{full_name}}**, who has been associated with **{{company_name}}** as **{{designation}}** in the **{{department}}** department from **{{join_date}}** to **{{association_end_date}}**.

In {{his_her}} capacity as {{designation}}, {{honorific}} {{last_name}} consistently distinguished {{himself_herself}} through {{notable_strengths}}. {{He_She}} collaborates seamlessly across teams, communicates with clarity, and approaches complex challenges with maturity and accountability.

Beyond {{his_her}} core technical and operational competencies, {{he_is}} a dependable, ethical, and proactive professional who elevates the standards of everyone working alongside {{him_her}}.

We recommend **{{honorific}} {{full_name}}** without reservation for any advanced academic program or senior professional opportunity {{he_she}} chooses to pursue, and we are confident that {{he_she}} will be an outstanding asset to any organization.`,
    isSystem: true,
  },
  {
    id: "tpl_training",
    name: "Training Completion Certificate",
    badge: "Certificates",
    vaultCategory: "ACADEMIC_EXP",
    documentTitle: "CERTIFICATE OF TRAINING COMPLETION",
    subjectLine: "Certification of Successful Training & Skill Assessment",
    refPrefix: "HR/TRN",
    showRecipientBlock: false,
    showCandidateAcceptance: false,
    customFields: [
      {
        key: "training_program_title",
        label: "Training Program / Module Name",
        type: "text",
        defaultValue: "Advanced Operational Excellence & Compliance Program",
      },
      {
        key: "training_duration_hours",
        label: "Training Duration (Hours / Weeks)",
        type: "text",
        defaultValue: "40 Hours",
      },
      {
        key: "training_completion_date",
        label: "Completion Date",
        type: "date",
        defaultValue: "",
      },
      {
        key: "assessment_grade",
        label: "Performance / Grade",
        type: "text",
        defaultValue: "Distinction (Grade A+)",
      },
    ],
    body: `This is to proudly certify that **{{honorific}} {{full_name}}** (Employee / Role ID: **{{emp_code}}**, **{{designation}}** — **{{department}}**) has successfully completed the corporate training program titled **"{{training_program_title}}"** conducted by **{{company_name}}**.

• **Program Duration**: {{training_duration_hours}}
• **Date of Completion**: {{training_completion_date}}
• **Evaluation Outcome**: {{assessment_grade}}

Throughout the training curriculum, {{he_she}} demonstrated strong engagement, practical mastery of core concepts, and commendable performance across all hands-on evaluations. {{He_Has}} fulfilled every requirement prescribed for certification.

We commend {{honorific}} {{last_name}} on expanding {{his_her}} professional capabilities and look forward to seeing {{him_her}} apply these skills in {{his_her}} role.`,
    isSystem: true,
  },
  {
    id: "tpl_appraisal",
    name: "Salary Increment & Appraisal Letter",
    badge: "Appraisal & HR",
    vaultCategory: "OFFER_CONTRACT",
    documentTitle: "PERFORMANCE APPRAISAL & SALARY REVISION LETTER",
    subjectLine: "Annual Performance Review & Compensation Revision — {{emp_code}}",
    refPrefix: "HR/APR",
    showRecipientBlock: true,
    showCandidateAcceptance: false,
    customFields: [
      {
        key: "effective_revision_date",
        label: "Effective Date of Revision",
        type: "date",
        defaultValue: "",
      },
      {
        key: "revised_monthly_ctc",
        label: "Revised Monthly Gross Salary",
        type: "text",
        defaultValue: "₹75,000",
      },
      {
        key: "revised_designation",
        label: "Revised Designation (if promoted)",
        type: "text",
        defaultValue: "",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

At **{{company_name}}**, we deeply value hard work, ownership, and measurable impact. Based on your performance evaluation for the review cycle, Management is pleased to recognize the dedication and results {{he_has}} delivered in the **{{department}}** department.

Effective **{{effective_revision_date}}**, your monthly gross compensation stands revised to **{{revised_monthly_ctc}}**{{revised_designation}}, subject to applicable statutory and tax deductions.

We appreciate {{his_her}} steadfast commitment to excellence and are confident that {{honorific}} {{last_name}} will continue to set high benchmarks in {{his_her}} responsibilities. All other terms of your employment remain unchanged.

Heartiest congratulations, and keep up the great work!`,
    isSystem: true,
  },
  {
    id: "tpl_bonafide",
    name: "Employment Bonafide / Verification Letter",
    badge: "Certificates",
    vaultCategory: "OTHER_DOC",
    documentTitle: "BONAFIDE EMPLOYMENT VERIFICATION CERTIFICATE",
    subjectLine: "To Whomsoever It May Concern",
    refPrefix: "HR/BNF",
    showRecipientBlock: false,
    showCandidateAcceptance: false,
    customFields: [
      {
        key: "verification_purpose",
        label: "Issued For Purpose",
        type: "text",
        defaultValue: "Passport / Visa / Bank / Address Verification",
      },
    ],
    body: `This is to certify that **{{honorific}} {{full_name}}** (Employee Code: **{{emp_code}}**) is a bonafide {{employee_type}} employee of **{{company_name}}**, working with us since **{{join_date}}** as **{{designation}}** in the **{{department}}** department.

As per our official Human Resources records, {{his_her}} current residential address is:
**{{full_address}}**

{{His_Her}} current gross monthly remuneration is **{{monthly_salary}}** (**{{annual_ctc}}** per annum).

This certificate is being issued upon {{his_her}} specific request solely for the purpose of **{{verification_purpose}}**, without any financial or legal liability on the part of **{{company_name}}** or its signatories.`,
    isSystem: true,
  },
  {
    id: "tpl_loan_sanction",
    name: "Loan / Salary Advance Sanction & Repayment Agreement",
    badge: "Loans & Payroll",
    vaultCategory: "LOAN_ADVANCE_DOC",
    documentTitle: "EMPLOYEE LOAN / SALARY ADVANCE SANCTION LETTER",
    subjectLine: "Sanction of {{title}} & Approved Repayment Schedule — {{emp_code}}",
    refPrefix: "HR/LN",
    showRecipientBlock: true,
    showCandidateAcceptance: true,
    allowRecipientESign: true,
    acceptanceLabel: "Accepted & Signed By Borrower / Employee",
    customFields: [
      {
        key: "title",
        label: "Loan / Advance Title",
        type: "text",
        defaultValue: "Employee Loan Facility",
      },
      {
        key: "sanctioned_amount",
        label: "Sanctioned Principal Amount",
        type: "text",
        defaultValue: "₹50,000",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

With reference to your application, **{{company_name}}** is pleased to approve your financial assistance facility titled **{{title}}** for a principal sum of **{{sanctioned_amount}}**, subject to the approved repayment terms and monthly EMI schedule below.

By accepting and signing below, you acknowledge receipt and agree to timely monthly repayment either via monthly payroll recovery or direct remittance as recorded by the Finance / HR Department.`,
    isSystem: true,
  },
  {
    id: "tpl_loan_closure",
    name: "Loan / Salary Advance Closure & No-Dues Certificate (NOC)",
    badge: "Loans & Payroll",
    vaultCategory: "LOAN_ADVANCE_DOC",
    documentTitle: "LOAN / ADVANCE CLOSURE & NO-DUES CERTIFICATE (NOC)",
    subjectLine: "Full Repayment & Closure Certificate for {{title}} — {{emp_code}}",
    refPrefix: "HR/NOC",
    showRecipientBlock: true,
    showCandidateAcceptance: true,
    allowRecipientESign: true,
    acceptanceLabel: "Acknowledged & Signed By Recipient",
    customFields: [
      {
        key: "title",
        label: "Loan / Advance Title",
        type: "text",
        defaultValue: "Employee Loan Facility",
      },
    ],
    body: `Dear **{{honorific}} {{full_name}}**,

This is to formally certify that your financial facility **{{title}}** granted by **{{company_name}}** has been repaid in full with zero outstanding balance remaining as of the closure date.

All monthly EMI installments and applicable charges stand settled as reflected in the official repayment ledger below, and no further dues remain recoverable against this facility.`,
    isSystem: true,
  },
];

export interface RenderContextInput {
  recipient: Partial<RecipientProfile>;
  genderMode: GenderPronounMode;
  femaleMaritalMode?: FemaleMaritalMode;
  letterhead: LetterheadConfig;
  issueDate: string;
  refNumber: string;
  customValues: Record<string, string>;
}

export function buildReplacementMap(
  input: RenderContextInput
): Record<string, string> {
  const {
    recipient,
    genderMode,
    femaleMaritalMode = "AUTO",
    letterhead,
    issueDate,
    refNumber,
    customValues,
  } = input;

  const fullName = (recipient.name || "").trim() || "Employee Name";
  const nameParts = fullName.split(/\s+/);
  const firstName =
    (recipient.firstName || "").trim() || nameParts[0] || fullName;
  const lastName =
    (recipient.lastName || "").trim() ||
    (nameParts.length > 1 ? nameParts.slice(1).join(" ") : firstName);

  const pronouns = resolveGenderPronouns(
    recipient.gender,
    genderMode,
    recipient.maritalStatus,
    femaleMaritalMode
  );

  const monthlySal = Number(recipient.monthlySalary || 0);
  const annualCtc = monthlySal * 12;

  const addressParts = [
    recipient.address,
    recipient.city,
    recipient.state,
    recipient.country,
    recipient.zip,
  ]
    .map((x) => (x || "").trim())
    .filter(Boolean);

  const fullAddress =
    addressParts.join(", ") || letterhead.jurisdictionCity || "India";

  const map: Record<string, string> = {
    full_name: fullName,
    first_name: firstName,
    last_name: lastName,
    emp_code: recipient.empCode || "N/A",
    role: recipient.roleLabel || recipient.role || "EMPLOYEE",
    designation: recipient.designation || "Executive",
    department: recipient.department || "Operations",
    employee_type: recipient.employeeType || "Permanent",
    work_type: recipient.workType || "On-Site",
    shift_name: recipient.shiftName || "General Shift",
    work_location:
      recipient.workLocation || letterhead.jurisdictionCity || "Head Office",
    reporting_manager: recipient.managerName || "Reporting Manager",
    join_date: formatReadableDate(recipient.joinDate) || formatReadableDate(issueDate),
    contract_end_date: formatReadableDate(recipient.contractEndDate) || "N/A",
    email: recipient.email || "",
    phone: recipient.phone || "",
    full_address: fullAddress,
    dob: formatReadableDate(recipient.dob) || "",
    qualification: recipient.qualification || "",
    experience: recipient.experience || "",
    marital_status: recipient.maritalStatus || "Single",
    pan_number: recipient.panNumber || "N/A",

    monthly_salary: formatIndianCurrency(monthlySal),
    annual_ctc: formatIndianCurrency(annualCtc),
    basic_salary: formatIndianCurrency(Number(recipient.basicSalary || 0)),
    hra_salary: formatIndianCurrency(Number(recipient.hraSalary || 0)),
    special_allowance: formatIndianCurrency(
      Number(recipient.specialAllowance || 0)
    ),

    honorific: pronouns.honorific,
    mr_ms: pronouns.mr_ms,
    he_she: pronouns.he_she,
    He_She: pronouns.He_She,
    him_her: pronouns.him_her,
    Him_Her: pronouns.Him_Her,
    his_her: pronouns.his_her,
    His_Her: pronouns.His_Her,
    his_hers: pronouns.his_hers,
    His_Hers: pronouns.His_Hers,
    himself_herself: pronouns.himself_herself,
    he_is: pronouns.he_is,
    He_Is: pronouns.He_Is,
    he_has: pronouns.he_has,
    He_Has: pronouns.He_Has,
    he_was: pronouns.he_was,
    He_Was: pronouns.He_Was,
    son_daughter: pronouns.son_daughter,

    company_name: letterhead.companyName,
    company_tagline: letterhead.tagline,
    company_address: letterhead.registeredAddress,
    branch_address: letterhead.branchAddress,
    company_email: letterhead.email,
    company_phone: letterhead.phone,
    company_website: letterhead.website,
    cin: letterhead.cin,
    tin: letterhead.tin,
    gstin: letterhead.gstin,
    pan: letterhead.pan || derivePanFromGstin(letterhead.gstin),
    company_gstin: letterhead.gstin,
    company_tan: letterhead.tin,
    company_cin: letterhead.cin,
    company_pan: letterhead.pan || derivePanFromGstin(letterhead.gstin),
    jurisdiction_city: letterhead.jurisdictionCity || "Mumbai",

    issue_date: formatReadableDate(issueDate) || issueDate,
    ref_number: refNumber,
    signatory_name: letterhead.signatoryName,
    signatory_designation: letterhead.signatoryDesignation,
  };

  for (const [k, rawVal] of Object.entries(customValues)) {
    if (k === "revised_designation") {
      map[k] = rawVal?.trim()
        ? ` along with your revised designation as **${rawVal.trim()}**`
        : "";
    } else if (rawVal && /^\d{4}-\d{2}-\d{2}$/.test(rawVal.trim())) {
      map[k] = formatReadableDate(rawVal);
    } else {
      map[k] = rawVal || `[${k.replace(/_/g, " ")}]`;
    }
  }

  return map;
}

export function renderTemplateString(
  rawText: string,
  replacements: Record<string, string>
): string {
  if (!rawText) return "";
  return rawText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
    if (Object.prototype.hasOwnProperty.call(replacements, key)) {
      return replacements[key];
    }
    return `{{${key}}}`;
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function sanitizeCssColor(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (trimmed.toLowerCase() === "transparent") return "transparent";
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export interface RichInlineSegment {
  text: string;
  bold?: boolean;
  color?: string;
  bg?: string;
}

export interface RichParagraphLine {
  text: string;
  color?: string;
  bg?: string;
}

export type RichBodyBlock =
  | {
      kind: "PARAGRAPH";
      rawBlockIndex: number;
      previewLabel: string;
      color?: string;
      bg?: string;
      lines: RichParagraphLine[];
    }
  | {
      kind: "TABLE";
      rawBlockIndex: number;
      previewLabel: string;
      headerColor?: string;
      bg?: string;
      textColor?: string;
      headers: string[];
      rows: string[][];
    };

function parseTagAttrs(attrStr: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z]+)\s*=\s*([^\s\]]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrStr)) !== null) {
    out[m[1].toLowerCase()] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

function splitBoldIntoSegments(
  raw: string,
  color?: string,
  bg?: string
): RichInlineSegment[] {
  if (!raw) return [];
  const parts = raw.split(/(\*\*.+?\*\*)/g);
  const res: RichInlineSegment[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      res.push({ text: part.slice(2, -2), bold: true, color, bg });
    } else {
      res.push({ text: part, bold: false, color, bg });
    }
  }
  return res;
}

export function parseRichInlineSegments(text: string): RichInlineSegment[] {
  if (!text) return [];
  const out: RichInlineSegment[] = [];
  const tokenRe =
    /\[(color|span|bg)\s*([^\]]*)\]([\s\S]*?)\[\/\1\]|\*\*\[color\s*([^\]]*)\]([\s\S]*?)\[\/color\]\*\*/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push(...splitBoldIntoSegments(text.slice(lastIndex, match.index)));
    }
    if (match[1]) {
      const tagName = match[1].toLowerCase();
      const rawAttrs = match[2].trim();
      const inner = match[3] || "";
      let col: string | undefined;
      let bg: string | undefined;

      if (rawAttrs.startsWith("=")) {
        const rest = rawAttrs.slice(1).trim();
        const firstSpace = rest.search(/\s/);
        const primaryVal =
          firstSpace === -1 ? rest : rest.slice(0, firstSpace).trim();
        if (tagName === "bg") {
          bg = sanitizeCssColor(primaryVal);
        } else {
          col = sanitizeCssColor(primaryVal);
        }
        if (firstSpace !== -1) {
          const extra = parseTagAttrs(rest.slice(firstSpace));
          if (extra.color) col = sanitizeCssColor(extra.color) ?? col;
          if (extra.bg) bg = sanitizeCssColor(extra.bg) ?? bg;
        }
      } else {
        const attrs = parseTagAttrs(rawAttrs);
        col = sanitizeCssColor(attrs.color);
        bg = sanitizeCssColor(attrs.bg);
      }
      out.push(...splitBoldIntoSegments(inner, col, bg));
    } else {
      // **[color=...]...[/color]**
      const rawAttrs = (match[4] || "").trim();
      const inner = match[5] || "";
      let col: string | undefined;
      let bg: string | undefined;
      if (rawAttrs.startsWith("=")) {
        col = sanitizeCssColor(rawAttrs.slice(1).split(/\s/)[0]);
      } else {
        const attrs = parseTagAttrs(rawAttrs);
        col = sanitizeCssColor(attrs.color);
        bg = sanitizeCssColor(attrs.bg);
      }
      for (const seg of splitBoldIntoSegments(inner, col, bg)) {
        out.push({ ...seg, bold: true });
      }
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    out.push(...splitBoldIntoSegments(text.slice(lastIndex)));
  }
  return out;
}

function stripFormattingForPreview(s: string): string {
  return s
    .replace(/\[(p|line|table|color|span|bg)[^\]]*\]/gi, "")
    .replace(/\[\/(p|line|color|span|bg)\]/gi, "")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseRichDocumentBody(renderedBody: string): RichBodyBlock[] {
  if (!renderedBody) return [];
  const rawBlocks = renderedBody.split(/\n\n+/);
  const blocks: RichBodyBlock[] = [];

  rawBlocks.forEach((rawBlock, idx) => {
    const trimmed = rawBlock.trim();
    if (!trimmed) return;

    const rawLines = trimmed.split("\n");
    const firstLine = rawLines[0].trim();
    const tableTagMatch = firstLine.match(/^\[table([^\]]*)\]$/i);
    const pipeLinesStartIdx = tableTagMatch ? 1 : 0;
    const candidateLines = rawLines.slice(pipeLinesStartIdx).filter((l) => l.trim().length > 0);
    const isPipeTable =
      candidateLines.length >= 1 &&
      candidateLines.every((l) => l.trim().startsWith("|"));

    if (tableTagMatch || (isPipeTable && candidateLines.length >= 2)) {
      const attrs = tableTagMatch ? parseTagAttrs(tableTagMatch[1]) : {};
      const parsedRows: string[][] = [];
      for (const l of candidateLines) {
        const rowStr = l.trim().replace(/^\|/, "").replace(/\|$/, "");
        const cells = rowStr.split("|").map((c) => c.trim());
        const isDividerRow =
          cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
        if (!isDividerRow) {
          parsedRows.push(cells);
        }
      }
      if (parsedRows.length > 0) {
        const headers = parsedRows[0];
        const rows = parsedRows.slice(1);
        blocks.push({
          kind: "TABLE",
          rawBlockIndex: idx,
          previewLabel: stripFormattingForPreview(headers.join(" | ")).slice(0, 48) || `Table ${idx + 1}`,
          headerColor: sanitizeCssColor(attrs.color || attrs.header),
          bg: sanitizeCssColor(attrs.bg),
          textColor: sanitizeCssColor(attrs.text),
          headers,
          rows,
        });
        return;
      }
    }

    // Paragraph block
    let bodyContent = trimmed;
    let paraColor: string | undefined;
    let paraBg: string | undefined;

    const pTagMatch = bodyContent.match(/^\[p([^\]]*)\]\r?\n?([\s\S]*?)(?:\[\/p\])?$/i);
    if (pTagMatch) {
      const attrs = parseTagAttrs(pTagMatch[1]);
      paraColor = sanitizeCssColor(attrs.color);
      paraBg = sanitizeCssColor(attrs.bg);
      bodyContent = pTagMatch[2];
    }

    const lines: RichParagraphLine[] = bodyContent.split("\n").map((ln) => {
      const lineMatch = ln.match(/^\[line([^\]]*)\]([\s\S]*?)(?:\[\/line\])?$/i);
      if (lineMatch) {
        const lAttrs = parseTagAttrs(lineMatch[1]);
        return {
          text: lineMatch[2],
          color: sanitizeCssColor(lAttrs.color),
          bg: sanitizeCssColor(lAttrs.bg),
        };
      }
      return { text: ln };
    });

    blocks.push({
      kind: "PARAGRAPH",
      rawBlockIndex: idx,
      previewLabel:
        stripFormattingForPreview(bodyContent).slice(0, 52) ||
        `Paragraph ${idx + 1}`,
      color: paraColor,
      bg: paraBg,
      lines,
    });
  });

  return blocks;
}

export function updateRichBlockColor(
  body: string,
  rawBlockIndex: number,
  updates: {
    color?: string | null;
    bg?: string | null;
    textColor?: string | null;
  }
): string {
  const parts = body.split(/\n\n+/);
  if (rawBlockIndex < 0 || rawBlockIndex >= parts.length) return body;

  const target = parts[rawBlockIndex].trim();
  const lines = target.split("\n");
  const first = lines[0].trim();
  const isTableTag = /^\[table([^\]]*)\]$/i.test(first);
  const nonTagLines = isTableTag ? lines.slice(1) : lines;
  const isTable =
    isTableTag ||
    (nonTagLines.length >= 2 &&
      nonTagLines.every((l) => !l.trim() || l.trim().startsWith("|")));

  if (isTable) {
    const existingAttrs = isTableTag
      ? parseTagAttrs(first.replace(/^\[table|\]$/gi, ""))
      : {};
    const nextColor =
      updates.color === undefined
        ? existingAttrs.color
        : updates.color || undefined;
    const nextBg =
      updates.bg === undefined ? existingAttrs.bg : updates.bg || undefined;
    const nextText =
      updates.textColor === undefined
        ? existingAttrs.text
        : updates.textColor || undefined;

    const attrParts = [
      nextColor ? `color=${nextColor}` : "",
      nextBg ? `bg=${nextBg}` : "",
      nextText ? `text=${nextText}` : "",
    ].filter(Boolean);

    parts[rawBlockIndex] =
      attrParts.length > 0
        ? `[table ${attrParts.join(" ")}]\n${nonTagLines.join("\n")}`
        : nonTagLines.join("\n");
    return parts.join("\n\n");
  }

  // Paragraph block
  const pMatch = target.match(/^\[p([^\]]*)\]\r?\n?([\s\S]*?)(?:\[\/p\])?$/i);
  const existingAttrs = pMatch ? parseTagAttrs(pMatch[1]) : {};
  const cleanContent = pMatch ? pMatch[2] : target;

  const nextColor =
    updates.color === undefined
      ? existingAttrs.color
      : updates.color || undefined;
  const nextBg =
    updates.bg === undefined ? existingAttrs.bg : updates.bg || undefined;

  const attrParts = [
    nextColor ? `color=${nextColor}` : "",
    nextBg ? `bg=${nextBg}` : "",
  ].filter(Boolean);

  parts[rawBlockIndex] =
    attrParts.length > 0
      ? `[p ${attrParts.join(" ")}]\n${cleanContent}`
      : cleanContent;
  return parts.join("\n\n");
}

function renderBrandTextHtml(
  text: string,
  cfg: TextColorConfig | undefined,
  fallbackColor: string
): string {
  if (!text) return "";
  if (!cfg || cfg.mode === "DEFAULT") {
    return `<span style="color:${fallbackColor};">${escapeHtml(text)}</span>`;
  }
  const palette =
    cfg.colors && cfg.colors.length > 0 ? cfg.colors : [fallbackColor];

  if (cfg.mode === "SINGLE") {
    return `<span style="color:${palette[0] || fallbackColor};">${escapeHtml(
      text
    )}</span>`;
  }
  if (cfg.mode === "GRADIENT") {
    const cols =
      palette.length >= 2 ? palette : [palette[0] || fallbackColor, "#4f46e5"];
    const angle = Number.isFinite(cfg.gradientAngle) ? cfg.gradientAngle : 90;
    return `<span style="background-image:linear-gradient(${angle}deg, ${cols.join(
      ", "
    )});-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-print-color-adjust:exact;print-color-adjust:exact;">${escapeHtml(
      text
    )}</span>`;
  }
  if (cfg.mode === "BY_WORD") {
    const tokens = text.split(/(\s+)/);
    const counts = cfg.wordCounts || [];
    const thresholds: number[] = [];
    let acc = 0;
    for (let i = 0; i < palette.length - 1; i++) {
      acc += Math.max(1, Math.round(Number(counts[i] ?? 1)));
      thresholds.push(acc);
    }
    let wordIdx = 0;
    return tokens
      .map((tok) => {
        if (!tok) return "";
        if (/^\s+$/.test(tok)) return escapeHtml(tok);
        let cIdx = 0;
        if (cfg.wordStrategy === "ALTERNATE") {
          cIdx = wordIdx % palette.length;
        } else if (cfg.wordStrategy === "CUSTOM_WORDS") {
          const assigned = cfg.customWordColorIndices?.[wordIdx];
          cIdx =
            assigned !== undefined
              ? Math.abs(Math.round(assigned)) % palette.length
              : wordIdx % palette.length;
        } else {
          cIdx = palette.length - 1;
          for (let c = 0; c < thresholds.length; c++) {
            if (wordIdx < thresholds[c]) {
              cIdx = c;
              break;
            }
          }
        }
        wordIdx++;
        return `<span style="color:${
          palette[cIdx] || fallbackColor
        };">${escapeHtml(tok)}</span>`;
      })
      .join("");
  }
  if (cfg.mode === "BY_LENGTH") {
    const chars = Array.from(text);
    const total = chars.length;
    if (total === 0) return "";
    const count = palette.length;
    const pcts =
      count === 1
        ? [100]
        : palette.map((_, i) =>
            Number(cfg.lengthPercentages?.[i] ?? Math.floor(100 / count))
          );
    const sum = pcts.reduce((a, b) => a + b, 0) || 100;
    let cum = 0;
    let prev = 0;
    let htmlOut = "";
    for (let i = 0; i < count; i++) {
      cum += (pcts[i] / sum) * 100;
      const end =
        i === count - 1
          ? total
          : Math.min(total, Math.max(prev, Math.round((cum / 100) * total)));
      if (end > prev) {
        htmlOut += `<span style="color:${
          palette[i] || fallbackColor
        };">${escapeHtml(chars.slice(prev, end).join(""))}</span>`;
        prev = end;
      }
    }
    return htmlOut;
  }
  return `<span style="color:${fallbackColor};">${escapeHtml(text)}</span>`;
}

function renderInlineSegmentsHtml(text: string): string {
  return parseRichInlineSegments(text)
    .map((seg) => {
      const escaped = escapeHtml(seg.text);
      const inner = seg.bold ? `<strong>${escaped}</strong>` : escaped;
      if (seg.color || seg.bg) {
        const styleParts = [
          seg.color ? `color:${seg.color}` : "",
          seg.bg && seg.bg !== "transparent"
            ? `background:${seg.bg};padding:1px 4px;border-radius:3px`
            : "",
        ].filter(Boolean);
        return `<span style="${styleParts.join(";")}">${inner}</span>`;
      }
      return inner;
    })
    .join("");
}

function renderRichBodyBlocksHtml(
  renderedBody: string,
  lh: LetterheadConfig
): string {
  const blocks = parseRichDocumentBody(renderedBody);
  return blocks
    .map((blk) => {
      if (blk.kind === "TABLE") {
        const hdrColor = blk.headerColor || lh.primaryColor;
        const rowTint = blk.bg || "#f8fafc";
        const cellText = blk.textColor || lh.bodyTextColor;
        const ths = blk.headers
          .map(
            (h) =>
              `<th style="padding:7px 10px;text-align:left;background:${hdrColor};color:#ffffff;font-weight:700;border:1px solid ${hdrColor};">${renderInlineSegmentsHtml(
                h
              )}</th>`
          )
          .join("");
        const trs = blk.rows
          .map(
            (row, rIdx) =>
              `<tr style="background:${
                rIdx % 2 === 1 ? rowTint : "#ffffff"
              };color:${cellText};">${row
                .map(
                  (cell) =>
                    `<td style="padding:6px 10px;border:1px solid ${hdrColor}33;">${renderInlineSegmentsHtml(
                      cell
                    )}</td>`
                )
                .join("")}</tr>`
          )
          .join("");
        return `<table style="width:100%;border-collapse:collapse;margin:0 0 13px 0;font-size:9.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
      }

      const pStyle = [
        "margin:0 0 11px 0",
        blk.color ? `color:${blk.color}` : "",
        blk.bg && blk.bg !== "transparent"
          ? `background:${blk.bg};padding:8px 12px;border-radius:6px;border-left:3px solid ${
              blk.color || lh.primaryColor
            }`
          : "",
      ]
        .filter(Boolean)
        .join(";");

      const lineHtml = blk.lines
        .map((ln) => {
          const inner = renderInlineSegmentsHtml(ln.text);
          if (ln.color || (ln.bg && ln.bg !== "transparent")) {
            const lStyle = [
              ln.color ? `color:${ln.color}` : "",
              ln.bg && ln.bg !== "transparent"
                ? `background:${ln.bg};padding:2px 6px;border-radius:4px;display:inline-block`
                : "",
            ]
              .filter(Boolean)
              .join(";");
            return `<span style="${lStyle}">${inner}</span>`;
          }
          return inner;
        })
        .join("<br/>");

      return `<p style="${pStyle}">${lineHtml}</p>`;
    })
    .join("");
}

export const ESIGN_SLOT_START = "<!--OPSPULSE_ESIGN_SLOT_START-->";
export const ESIGN_SLOT_END = "<!--OPSPULSE_ESIGN_SLOT_END-->";

export function buildStandaloneDocumentHtmlDataUrl(params: {
  letterhead: LetterheadConfig;
  orgLogoUrl: string | null;
  documentTitle: string;
  subjectLine: string;
  refNumber: string;
  issueDate: string;
  recipient: Partial<RecipientProfile>;
  honorific: string;
  showRecipientBlock: boolean;
  showCandidateAcceptance: boolean;
  acceptanceLabel?: string;
  allowRecipientESign?: boolean;
  renderedBody: string;
  /** Optional rich HTML blocks imported from an external PDF / Word (.docx, .doc) file, rendered without altering source formatting. */
  importedHtmlBlocks?: string[] | null;
  showRefBarOverride?: boolean;
  showDateBarOverride?: boolean;
  headingStyle?: Partial<TemplateHeadingStyle>;
  showSignatoryBlock?: boolean;
  signatureId?: string | null;
  stampId?: string | null;
  signaturePlacement?: Partial<AssetPlacement>;
  stampPlacement?: Partial<AssetPlacement>;
}): { dataUrl: string; sizeBytes: number } {
  const {
    letterhead: lh,
    orgLogoUrl,
    documentTitle,
    subjectLine,
    refNumber,
    issueDate,
    recipient,
    honorific,
    showRecipientBlock,
    showCandidateAcceptance,
    acceptanceLabel,
    allowRecipientESign,
    renderedBody,
    importedHtmlBlocks,
    showRefBarOverride,
    showDateBarOverride,
    headingStyle,
    showSignatoryBlock,
    signatureId,
    stampId,
    signaturePlacement,
    stampPlacement,
  } = params;
  const signAssets = resolveSignAssets(lh, { signatureId, stampId });
  const sigPl = fitPlacementToRatio(
    signaturePlacement
      ? normalizePlacement(signaturePlacement, signAssets.signaturePlacement)
      : signAssets.signaturePlacement,
    signAssets.signatureRatio
  );
  const stPl = fitPlacementToRatio(
    stampPlacement
      ? normalizePlacement(stampPlacement, signAssets.stampPlacement)
      : signAssets.stampPlacement,
    signAssets.stampRatio
  );
  const effectiveShowAcceptance = Boolean(
    showCandidateAcceptance || allowRecipientESign
  );
  const placedImg = (url: string, pl: AssetPlacement, extra = "") =>
    `<img src="${url}" style="position:absolute;left:${pl.x}px;top:${pl.y}px;width:${pl.w}px;height:${pl.h}px;object-fit:${pl.keepAspect ? "contain" : "fill"};${pl.rotation ? `transform:rotate(${pl.rotation}deg);transform-origin:center center;` : ""}${extra}" />`;
  const sigOn = lh.showSignatoryBlock !== false && showSignatoryBlock !== false;
  const baseRdVis = resolveRefDateVisibility(lh);
  const rdVis = {
    showRef:
      typeof showRefBarOverride === "boolean"
        ? showRefBarOverride
        : baseRdVis.showRef,
    showDate:
      typeof showDateBarOverride === "boolean"
        ? showDateBarOverride
        : baseRdVis.showDate,
  };
  const hdgStyle = normalizeHeadingStyle(headingStyle);
  const hdg = getHeadingRender(documentTitle, hdgStyle, lh);
  const headingHtml =
    documentTitle && hdgStyle.position !== "HIDDEN"
      ? `<div style="${cssDeclsToInline(hdg.wrapper)};margin:6px 0 14px 0;"><div style="${cssDeclsToInline(
          hdg.span
        )}">${escapeHtml(hdg.text)}</div></div>`
      : "";

  const logoUrl =
    lh.logoSource === "CUSTOM"
      ? lh.customLogoUrl
      : lh.logoSource === "ORGANIZATION"
      ? orgLogoUrl
      : null;

  const fontStack = getLetterheadFontStack(lh.fontFamily);
  const hasImportedBlocks =
    Array.isArray(importedHtmlBlocks) && importedHtmlBlocks.length > 0;
  const paragraphs = hasImportedBlocks
    ? `<div class="imported-source-content" style="text-align:initial;">${importedHtmlBlocks.join(
        "\n"
      )}</div>`
    : renderRichBodyBlocksHtml(renderedBody, lh);
  const sheetBg = sanitizeCssColor(lh.pageBgColor) || "#ffffff";
  const bodyAreaBg = sanitizeCssColor(lh.bodyBgColor);

  const regIds = [
    lh.cin ? `CIN: ${escapeHtml(lh.cin)}` : "",
    lh.gstin ? `GSTIN: ${escapeHtml(lh.gstin)}` : "",
    lh.tin ? `TIN: ${escapeHtml(lh.tin)}` : "",
    lh.pan ? `PAN: ${escapeHtml(lh.pan)}` : "",
  ]
    .filter(Boolean)
    .join("  •  ");

  const stdIconColor = resolveContactIconColor(lh);
  const stdIconPx = Math.max(8, lh.contactIconSizePx || 12);
  const stdContactColor = lh.contactTextColor || "#475569";
  const stdContactItems = getLetterheadContactItems(lh);
  const stdPlacement = lh.showContactInHeader
    ? lh.contactPlacement || "BESIDE_HEADER"
    : "BESIDE_HEADER";

  const iconSvg = (kind: LetterheadContactItem["kind"]) =>
    lh.showContactIcons
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${stdIconPx}" height="${stdIconPx}" viewBox="0 0 24 24" fill="none" stroke="${stdIconColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;vertical-align:middle;">${CONTACT_ICON_SVG_PATHS[kind]}</svg>`
      : "";

  const dividerHtml = lh.showHeaderDivider
    ? dividerSpecToHtml(
        getDividerSpec(lh.headerDividerStyle, lh.headerDivider, lh),
        "margin-top:12px;"
      )
    : "";
  const hdrFont = getSectionFontStack(lh.headerFontFamily);
  const ftrFont = getSectionFontStack(lh.footerFontFamily);
  const contactPx = lh.contactFontSizePx || 9.5;

  const stripJustify =
    lh.contactStripAlign === "LEFT"
      ? "flex-start"
      : lh.contactStripAlign === "CENTER"
      ? "center"
      : lh.contactStripAlign === "RIGHT"
      ? "flex-end"
      : "space-between";

  const contactStripHtml =
    lh.showContactInHeader &&
    (stdPlacement === "ABOVE_DIVIDER" || stdPlacement === "BELOW_DIVIDER") &&
    stdContactItems.length > 0
      ? `<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:${stripJustify};gap:4px 16px;margin-top:9px;font-size:${contactPx}px;color:${stdContactColor};">${stdContactItems
          .map(
            (it) =>
              `<span style="display:inline-flex;align-items:center;gap:5px;">${iconSvg(
                it.kind
              )}<span>${escapeHtml(it.text)}</span></span>`
          )
          .join("")}</div>`
      : "";

  const companyIsRight = lh.headerLayout === "LOGO_LEFT_TEXT_RIGHT";
  const companyIsCenter = lh.headerLayout === "CENTERED_CREST";
  const companyAlign = companyIsCenter ? "center" : companyIsRight ? "right" : "left";

  const contactBesideHtml =
    lh.showContactInHeader && stdPlacement === "BESIDE_HEADER"
      ? `<div style="text-align:${
          companyIsCenter ? "center" : "right"
        };font-size:${contactPx}px;color:${stdContactColor};line-height:1.55;max-width:${
          companyIsCenter ? "100%" : "260px"
        };${companyIsCenter || companyIsRight ? "margin-top:6px;" : ""}">${stdContactItems
          .map(
            (it) =>
              `<div style="display:flex;align-items:center;gap:5px;justify-content:${
                companyIsCenter ? "center" : "flex-end"
              };"><span>${escapeHtml(it.text)}</span>${iconSvg(it.kind)}</div>`
          )
          .join("")}${
          lh.branchAddress
            ? `<div style="opacity:0.85;">Branch: ${escapeHtml(lh.branchAddress)}</div>`
            : ""
        }</div>`
      : "";

  const logoBlockHtml =
    logoUrl || (lh.showLogoCaption && lh.logoCaptionText)
      ? `<div style="display:flex;flex-direction:column;align-items:center;flex-shrink:0;">${
          logoUrl
            ? `<img src="${logoUrl}" style="height:${lh.logoHeightPx}px;width:auto;object-fit:contain;" />`
            : ""
        }${
          lh.showLogoCaption && lh.logoCaptionText
            ? `<div style="font-size:${
                lh.logoCaptionFontSizePx || 13
              }px;font-weight:${
                LOGO_CAPTION_WEIGHT_CSS[lh.logoCaptionWeight || "SEMIBOLD"]
              };margin-top:4px;line-height:1.2;">${renderBrandTextHtml(
                lh.logoCaptionText,
                lh.logoCaptionUseCompanyColors !== false
                  ? lh.companyNameColor
                  : lh.logoCaptionColor,
                lh.primaryColor
              )}</div>`
            : ""
        }</div>`
      : "";

  const companyBlockHtml = `<div style="text-align:${companyAlign};">
      <div style="font-size:${lh.companyNameFontSizePx || 20}px;font-weight:800;letter-spacing:0.2px;">${renderBrandTextHtml(
        lh.companyName,
        lh.companyNameColor,
        lh.primaryColor
      )}</div>
      ${
        lh.showTagline && lh.tagline
          ? `<div style="font-size:${lh.taglineFontSizePx || 11}px;font-weight:600;margin-top:2px;">${renderBrandTextHtml(
              lh.tagline,
              lh.taglineColor,
              lh.secondaryColor
            )}</div>`
          : ""
      }
      ${
        lh.showRegIdsInHeader && regIds
          ? `<div style="font-size:${lh.regIdsFontSizePx || 9.5}px;color:${lh.regIdsColor || "#64748b"};margin-top:3px;font-weight:600;">${regIds}</div>`
          : ""
      }
    </div>`;

  const topRowHtml = companyIsCenter
    ? `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;">${logoBlockHtml}${companyBlockHtml}${contactBesideHtml}</div>`
    : companyIsRight
    ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:18px;">${logoBlockHtml}<div style="display:flex;flex-direction:column;align-items:flex-end;">${companyBlockHtml}${contactBesideHtml}</div></div>`
    : lh.headerLayout === "SPLIT_RIGHT_LOGO"
    ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;"><div>${companyBlockHtml}${contactBesideHtml}</div>${logoBlockHtml}</div>`
    : `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;"><div style="display:flex;align-items:center;gap:14px;">${logoBlockHtml}${companyBlockHtml}</div>${contactBesideHtml}</div>`;

  const includeDivider = lh.headerLayout !== "EXECUTIVE_BOX";
  const hasTintedHdrBg = Boolean(
    lh.headerBgColor &&
      !["#ffffff", "#fff", "transparent"].includes(
        lh.headerBgColor.trim().toLowerCase()
      )
  );
  const hasTintedFtrBg = Boolean(
    lh.footerBgColor &&
      !["#ffffff", "#fff", "transparent"].includes(
        lh.footerBgColor.trim().toLowerCase()
      )
  );

  const headerHtml =
    lh.headerMode === "NONE_PREPRINTED"
      ? `<div style="height:${lh.preprintedTopMarginMm}mm;"></div>`
      : lh.headerMode === "IMAGE_BANNER" && lh.headerBannerUrl
      ? (() => {
          const bl = getBannerImageLayout(lh, "HEADER");
          return `<div style="${cssDeclsToInline(bl.wrapper)};margin-bottom:18px;"><img src="${lh.headerBannerUrl}" style="${cssDeclsToInline(bl.img)}" /></div>`;
        })()
      : `<div style="background:${lh.headerBgColor};margin-bottom:18px;${hdrFont ? `font-family:${hdrFont};` : ""}${
          lh.headerLayout === "EXECUTIVE_BOX"
            ? `border:1px solid ${lh.primaryColor}30;border-radius:12px;padding:12px;`
            : hasTintedHdrBg
            ? "border-radius:8px;padding:8px 12px;"
            : "padding:4px 0;"
        }">
          ${
            lh.headerLayout === "MODERN_RIBBON"
              ? `<div style="height:7px;margin:${hasTintedHdrBg ? "-8px -12px 10px -12px" : "-4px 0 10px 0"};background-image:linear-gradient(90deg, ${lh.primaryColor}, ${lh.secondaryColor});"></div>`
              : ""
          }
          ${topRowHtml}
          ${stdPlacement === "ABOVE_DIVIDER" ? contactStripHtml : ""}
          ${includeDivider ? dividerHtml : ""}
          ${stdPlacement === "BELOW_DIVIDER" ? contactStripHtml : ""}
        </div>`;

  const footerHtml =
    lh.footerMode === "NONE_PREPRINTED"
      ? `<div style="height:${lh.preprintedBottomMarginMm}mm;"></div>`
      : lh.footerMode === "IMAGE_BANNER" && lh.footerBannerUrl
      ? (() => {
          const bl = getBannerImageLayout(lh, "FOOTER");
          return `<div style="margin-top:24px;"><div style="${cssDeclsToInline(bl.wrapper)}"><img src="${lh.footerBannerUrl}" style="${cssDeclsToInline(bl.img)}" /></div></div>`;
        })()
      : `<div style="margin-top:28px;">${
          lh.showFooterDivider
            ? dividerSpecToHtml(
                getDividerSpec(
                  lh.footerDividerStyle || "SOLID",
                  lh.footerDivider,
                  lh
                ),
                ""
              )
            : ""
        }<div style="background:${lh.footerBgColor};padding:${
          hasTintedFtrBg ? "10px 14px" : "10px 0 4px 0"
        };font-size:${
          lh.footerFontSizePx || 9
        }px;color:${lh.footerTextColor || "#475569"};line-height:1.5;${
          ftrFont ? `font-family:${ftrFont};` : ""
        }">
          ${
            lh.showAddressInFooter && lh.registeredAddress
              ? `<div><strong style="color:${
                  lh.footerLabelColor || "#334155"
                };">Registered Office:</strong> ${escapeHtml(
                  lh.registeredAddress
                )}</div>`
              : ""
          }
          ${
            lh.showContactInFooter
              ? `<div>${escapeHtml(
                  [
                    lh.phone ? `Tel: ${lh.phone}` : "",
                    lh.email ? `Email: ${lh.email}` : "",
                    lh.showWebsiteInFooter && lh.website
                      ? `Web: ${lh.website}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join("  •  ")
                )}</div>`
              : ""
          }
          ${
            lh.showRegIdsInFooter && regIds
              ? `<div style="opacity:0.85;">${regIds}</div>`
              : ""
          }
          ${
            lh.showFooterNote !== false && lh.customFooterNote
              ? `<div style="margin-top:3px;${
                  lh.footerNoteItalic !== false ? "font-style:italic;" : ""
                }color:${lh.footerNoteColor || "#94a3b8"};">${escapeHtml(
                  lh.customFooterNote
                )}</div>`
              : ""
          }
        </div></div>`;

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(documentTitle)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  body {
    margin: 0;
    padding: 0;
    background: ${sheetBg};
    font-family: ${fontStack};
    color: ${lh.bodyTextColor};
    font-size: ${lh.bodyFontSizePt}pt;
    line-height: ${lh.lineHeight};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet {
    width: 210mm;
    min-height: 297mm;
    box-sizing: border-box;
    margin: 0 auto;
    padding: ${lh.pageMarginMm}mm;
    background: ${sheetBg};
  }
  /* Header & footer repeat on every printed A4 page */
  table.pg { width: 100%; border-collapse: collapse; }
  table.pg > thead > tr > td,
  table.pg > tfoot > tr > td,
  table.pg > tbody > tr > td { padding: 0; vertical-align: top; }
  table.pg > tfoot > tr > td { vertical-align: bottom; }
  @media print {
    @page { size: A4 portrait; margin: ${lh.pageMarginMm}mm 0; }
    .sheet { min-height: 0; padding: 0 ${lh.pageMarginMm}mm; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <table class="pg">
    <thead><tr><td>${headerHtml}</td></tr></thead>
    <tfoot><tr><td>${footerHtml}</td></tr></tfoot>
    <tbody><tr><td>
    <div>
      ${
        rdVis.showRef || rdVis.showDate
          ? `<div style="display:flex;justify-content:space-between;font-size:10pt;margin-bottom:14px;color:#334155;font-weight:600;">
              ${rdVis.showRef ? `<span>Ref: ${escapeHtml(refNumber)}</span>` : ""}
              ${rdVis.showDate ? `<span>Date: ${escapeHtml(formatReadableDate(issueDate) || issueDate)}</span>` : ""}
            </div>`
          : ""
      }
      ${hdgStyle.position === "TOP" ? headingHtml : ""}
      ${
        showRecipientBlock
          ? `<div style="margin-bottom:14px;font-size:10pt;line-height:1.45;">
              <div><strong>To,</strong></div>
              <div><strong>${escapeHtml(
                `${honorific} ${recipient.name || ""}`.trim()
              )}</strong></div>
              ${
                recipient.designation
                  ? `<div>${escapeHtml(recipient.designation)}${
                      recipient.department
                        ? ` — ${escapeHtml(recipient.department)}`
                        : ""
                    }</div>`
                  : ""
              }
              ${
                recipient.empCode
                  ? `<div>ID: ${escapeHtml(recipient.empCode)}</div>`
                  : ""
              }
            </div>`
          : ""
      }
      ${hdgStyle.position === "AFTER_RECIPIENT" ? headingHtml : ""}
      ${
        subjectLine
          ? `<div style="margin-bottom:14px;font-weight:700;color:${
              lh.headingColor
            };">Subject: ${renderInlineSegmentsHtml(subjectLine)}</div>`
          : ""
      }
      <div style="text-align:${lh.textAlign};${
    bodyAreaBg && bodyAreaBg !== "transparent"
      ? `background:${bodyAreaBg};padding:12px 14px;border-radius:8px;`
      : ""
  }">
        ${paragraphs}
      </div>
      ${sigOn || effectiveShowAcceptance ? `<div style="margin-top:28px;display:flex;justify-content:space-between;align-items:flex-end;gap:24px;">
        ${
          sigOn
            ? `<div>
          ${
            lh.showForCompanyLine !== false
              ? `<div style="font-size:10pt;margin-bottom:8px;">For <strong>${escapeHtml(lh.companyName)}</strong>,</div>`
              : ""
          }
          <div style="position:relative;height:${lh.signAreaHeightPx || 60}px;">
            ${
              lh.showSignatureImage !== false && signAssets.signatureUrl
                ? placedImg(signAssets.signatureUrl, sigPl)
                : ""
            }
            ${
              lh.showStamp && signAssets.stampUrl
                ? placedImg(signAssets.stampUrl, stPl, "opacity:0.92;")
                : ""
            }
          </div>
          ${
            lh.showSignatoryName !== false
              ? `<div style="font-weight:700;color:${lh.headingColor};border-top:1px solid #94a3b8;padding-top:4px;display:inline-block;min-width:190px;">${escapeHtml(lh.signatoryName)}</div>`
              : `<div style="border-top:1px solid #94a3b8;width:190px;"></div>`
          }
          ${
            lh.showSignatoryDesignation !== false && lh.signatoryDesignation
              ? `<div style="font-size:9.5pt;color:#475569;">${escapeHtml(lh.signatoryDesignation)}</div>`
              : ""
          }
        </div>`
            : "<div></div>"
        }
        ${
          effectiveShowAcceptance
            ? `<div style="text-align:left;min-width:210px;">
                ${ESIGN_SLOT_START}<div data-esign-slot="recipient" style="min-height:52px;display:flex;align-items:flex-end;padding-bottom:4px;">${
                  allowRecipientESign
                    ? `<span style="font-size:8.5pt;color:#b45309;background:#fffbeb;border:1px dashed #f59e0b;border-radius:6px;padding:3px 8px;font-weight:600;">Awaiting Recipient E-Signature</span>`
                    : ""
                }</div>${ESIGN_SLOT_END}
                <div style="font-weight:700;color:${
                  lh.headingColor
                };border-top:1px solid #94a3b8;padding-top:4px;display:inline-block;min-width:200px;text-align:left;">
                  ${escapeHtml(
                    acceptanceLabel || "Accepted & Signed By Recipient"
                  )}
                </div>
                <div style="font-size:9.5pt;color:#475569;text-align:left;">${escapeHtml(
                  `${honorific} ${recipient.name || ""}`.trim()
                )}</div>
              </div>`
            : ""
        }
      </div>` : ""}
    </div>
    </td></tr></tbody>
    </table>
  </div>
</body>
</html>`;

  const encoded = encodeURIComponent(html);
  const dataUrl = `data:text/html;charset=utf-8,${encoded}`;
  return {
    dataUrl,
    sizeBytes: new Blob([html]).size,
  };
}

/**
 * Injects a recipient's completed electronic signature image, signer identity,
 * role, and timestamp directly into a Vault HTML document (replacing the
 * pending E-Sign slot inside "Accepted & Signed By Recipient", or appending an
 * official Electronic Signature Certificate block if no slot marker is present).
 */
export function embedRecipientESignatureIntoDataUrl(
  fileDataUrl: string,
  mimeType: string,
  info: {
    signatureDataUrl: string;
    signedByName: string;
    signedByRole: string;
    signedByEmail?: string | null;
    signedAtIso: string;
    label?: string | null;
  }
): { fileDataUrl: string; fileSizeBytes: number; mimeType: string } {
  const readableDate = new Date(info.signedAtIso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const stampHtml = `<div data-esign-completed="true" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding-bottom:4px;">
    <img src="${info.signatureDataUrl}" alt="E-Signature of ${escapeHtml(
      info.signedByName
    )}" style="height:48px;max-width:210px;width:auto;object-fit:contain;display:block;" />
    <div style="font-size:7.5pt;color:#047857;font-weight:700;letter-spacing:0.2px;">
      ✓ E-Signed by ${escapeHtml(info.signedByName)} (${escapeHtml(
        info.signedByRole
      )}) • ${escapeHtml(readableDate)}
    </div>
  </div>`;

  if (
    mimeType === "text/html" &&
    fileDataUrl.startsWith("data:text/html")
  ) {
    const commaIdx = fileDataUrl.indexOf(",");
    if (commaIdx > 0) {
      const meta = fileDataUrl.slice(0, commaIdx);
      const payload = fileDataUrl.slice(commaIdx + 1);
      let html = meta.includes(";base64")
        ? Buffer.from(payload, "base64").toString("utf-8")
        : decodeURIComponent(payload);

      const sIdx = html.indexOf(ESIGN_SLOT_START);
      const eIdx = html.indexOf(ESIGN_SLOT_END);
      if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
        html =
          html.slice(0, sIdx) +
          ESIGN_SLOT_START +
          stampHtml +
          ESIGN_SLOT_END +
          html.slice(eIdx + ESIGN_SLOT_END.length);
      } else {
        const certBlock = `<div style="margin:24px auto 0 auto;max-width:174mm;padding:12px 16px;border:1px solid #10b981;background:#ecfdf5;border-radius:8px;font-family:sans-serif;">
          <div style="font-size:9pt;font-weight:700;color:#065f46;margin-bottom:6px;">${escapeHtml(
            info.label || "Accepted & Electronically Signed By Recipient"
          )}</div>
          ${stampHtml}
        </div>`;
        if (html.includes("</body>")) {
          html = html.replace("</body>", `${certBlock}</body>`);
        } else {
          html += certBlock;
        }
      }
      const nextUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
      return {
        fileDataUrl: nextUrl,
        fileSizeBytes: Buffer.byteLength(html, "utf-8"),
        mimeType: "text/html",
      };
    }
  }

  // If an admin requested e-sign on a non-HTML file (e.g. uploaded PDF/image), keep original fileDataUrl
  // (eSignatureDataUrl & metadata are stored directly on EmployeeDocument and shown in the viewer!)
  return {
    fileDataUrl,
    fileSizeBytes: fileDataUrl.length,
    mimeType,
  };
}
