"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
import { StyledBrandText } from "@/components/BrandTextColorEditor";
import DraggableSignAsset from "@/components/DraggableSignAsset";
import {
  cssDeclsToReactStyle,
  formatReadableDate,
  getBannerImageLayout,
  getHeadingRender,
  DEFAULT_SIGNATURE_PLACEMENT,
  DEFAULT_STAMP_PLACEMENT,
  fitPlacementToRatio,
  normalizePlacement,
  resolveSignAssets,
  type AssetPlacement,
  resolveRefDateVisibility,
  normalizeHeadingStyle,
  type TemplateHeadingStyle,
  getLetterheadContactItems,
  getDividerSpec,
  getLetterheadFontStack,
  getSectionFontStack,
  LOGO_CAPTION_WEIGHT_CSS,
  type DividerStyle,
  parseRichDocumentBody,
  parseRichInlineSegments,
  resolveContactIconColor,
  sanitizeCssColor,
  type LetterheadConfig,
  type LetterheadContactItem,
  type OrganizationIdentity,
  type RecipientProfile,
} from "@/lib/document-studio";
import { Link2, Mail, MapPin, Phone } from "lucide-react";

interface Props {
  sheetRef?: React.Ref<HTMLDivElement>;
  letterhead: LetterheadConfig;
  orgLogoUrl: string | null;
  organization?: Partial<
    OrganizationIdentity & {
      companyGstin?: string | null;
      companyCin?: string | null;
      cinNumber?: string | null;
      companyTan?: string | null;
      companyPan?: string | null;
    }
  > | null;
  documentTitle: string;
  subjectLine?: string;
  refNumber: string;
  issueDate: string;
  recipient?: Partial<RecipientProfile>;
  honorific?: string;
  showRecipientBlock?: boolean;
  showCandidateAcceptance?: boolean;
  allowRecipientESign?: boolean;
  acceptanceLabel?: string;
  renderedBody: string;
  /** Optional rich HTML blocks imported directly from external PDF / Word (.docx, .doc) preserving exact source formatting. */
  importedHtmlBlocks?: string[] | null;
  /** Optional per-document Ref No. & Issue Date bar overrides. */
  showRefBarOverride?: boolean;
  showDateBarOverride?: boolean;
  headingStyle?: Partial<TemplateHeadingStyle>;
  /** Per-template override; false hides the company signatory block. */
  showSignatoryBlock?: boolean;
  /** Per-document / per-template choice of signature & stamp from the library. */
  signatureId?: string | null;
  stampId?: string | null;
  /** Per-document placement override (falls back to letterhead placement). */
  signaturePlacement?: Partial<AssetPlacement> | null;
  stampPlacement?: Partial<AssetPlacement> | null;
  /** Enables drag & resize of signature / stamp in this preview. */
  editableSignPlacement?: boolean;
  onSignPlacementChange?: (
    which: "signature" | "stamp",
    next: AssetPlacement
  ) => void;
  compactPreview?: boolean;
}

function renderRichSegments(text: string): React.ReactNode[] {
  const segs = parseRichInlineSegments(text);
  return segs.map((seg, idx) => {
    const content = seg.bold ? (
      <strong className="font-bold">{seg.text}</strong>
    ) : (
      seg.text
    );
    if (seg.color || (seg.bg && seg.bg !== "transparent")) {
      return (
        <span
          key={idx}
          style={{
            color: seg.color,
            backgroundColor:
              seg.bg && seg.bg !== "transparent" ? seg.bg : undefined,
            padding:
              seg.bg && seg.bg !== "transparent" ? "1px 4px" : undefined,
            borderRadius:
              seg.bg && seg.bg !== "transparent" ? "3px" : undefined,
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
        >
          {content}
        </span>
      );
    }
    return <React.Fragment key={idx}>{content}</React.Fragment>;
  });
}

function stripTaxLabelPrefix(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:GSTIN|CIN|TAN|TIN|PAN|REG(?:\.?\s*NO\.?)?)\s*[:\-]\s*/i, "")
    .trim();
}

function parseCombinedTaxFields(raw: string): Partial<{
  gstin: string;
  cin: string;
  tan: string;
  tin: string;
  pan: string;
  reg: string;
}> {
  const out: Partial<{
    gstin: string;
    cin: string;
    tan: string;
    tin: string;
    pan: string;
    reg: string;
  }> = {};
  const parts = raw
    .split(/\s*[•·|;]\s*|\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const m = part.match(
      /^(GSTIN|CIN|TAN|TIN|PAN|REG(?:\.?\s*NO\.?)?)\s*[:\-]\s*(.+)$/i
    );
    if (!m) continue;
    const key = m[1].toUpperCase();
    const val = m[2].trim();
    if (!val) continue;
    if (key === "GSTIN" && !out.gstin) out.gstin = val;
    else if (key === "CIN" && !out.cin) out.cin = val;
    else if (key === "TAN" && !out.tan) out.tan = val;
    else if (key === "TIN" && !out.tin) out.tin = val;
    else if (key === "PAN" && !out.pan) out.pan = val;
    else if (key.startsWith("REG") && !out.reg) out.reg = val;
  }
  return out;
}

function isCombinedTaxBlob(raw: string): boolean {
  const matches = raw.match(
    /\b(?:GSTIN|CIN|TAN|TIN|PAN|REG(?:\.?\s*NO\.?)?)\s*[:\-]/gi
  );
  return Boolean(matches && matches.length >= 2);
}

export default function DocumentLetterheadSheet({
  sheetRef,
  letterhead: lh,
  orgLogoUrl,
  organization,
  documentTitle,
  subjectLine,
  refNumber,
  issueDate,
  recipient,
  honorific = "Mr.",
  showRecipientBlock = true,
  showCandidateAcceptance = false,
  allowRecipientESign = false,
  acceptanceLabel = "Accepted & Signed By Recipient",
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
  editableSignPlacement = false,
  onSignPlacementChange,
  compactPreview = false,
}: Props) {
  const signAssets = resolveSignAssets(lh, { signatureId, stampId });
  const [selectedAsset, setSelectedAsset] = useState<
    "signature" | "stamp" | null
  >(null);
  useEffect(() => {
    if (!selectedAsset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedAsset(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedAsset]);
  useEffect(() => {
    if (!editableSignPlacement) setSelectedAsset(null);
  }, [editableSignPlacement]);
  // Real image ratios: from library metadata, else measured when the <img> loads
  const [loadedRatios, setLoadedRatios] = useState<Record<string, number>>({});
  const rememberRatio = (url: string | null, img: HTMLImageElement) => {
    if (!url || !img.naturalWidth || !img.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight;
    setLoadedRatios((prev) =>
      prev[url] && Math.abs(prev[url] - r) < 0.001 ? prev : { ...prev, [url]: r }
    );
  };
  const sigRatio =
    signAssets.signatureRatio ??
    (signAssets.signatureUrl ? loadedRatios[signAssets.signatureUrl] : null) ??
    null;
  const stampRatio =
    signAssets.stampRatio ??
    (signAssets.stampUrl ? loadedRatios[signAssets.stampUrl] : null) ??
    null;
  const sigPlacement = fitPlacementToRatio(
    signaturePlacement
      ? normalizePlacement(signaturePlacement, signAssets.signaturePlacement)
      : signAssets.signaturePlacement,
    sigRatio
  );
  const stampPlacementResolved = fitPlacementToRatio(
    stampPlacement
      ? normalizePlacement(stampPlacement, signAssets.stampPlacement)
      : signAssets.stampPlacement,
    stampRatio
  );
  const activeLogoUrl =
    lh.logoSource === "CUSTOM"
      ? lh.customLogoUrl
      : lh.logoSource === "ORGANIZATION"
      ? orgLogoUrl
      : null;

  const watermarkImg =
    lh.watermarkMode === "CUSTOM_IMAGE"
      ? lh.watermarkImageUrl
      : lh.watermarkMode === "ORG_LOGO"
      ? activeLogoUrl || orgLogoUrl
      : null;

  const fontStack = getLetterheadFontStack(lh.fontFamily);

  const lhWithOptionalTan = lh as LetterheadConfig & { tan?: string };
  const parsedFromBlobs = [
    lh.cin,
    lh.gstin,
    lh.tin,
    lhWithOptionalTan.tan,
    lh.pan,
    organization?.companyTaxId,
  ]
    .filter((v): v is string => typeof v === "string" && isCombinedTaxBlob(v))
    .reduce<ReturnType<typeof parseCombinedTaxFields>>(
      (acc, v) => ({ ...parseCombinedTaxFields(v), ...acc }),
      {}
    );

  const cleanField = (val: string | null | undefined) => {
    const t = (val || "").trim();
    if (!t || isCombinedTaxBlob(t)) return "";
    return stripTaxLabelPrefix(t);
  };

  const resolvedGstin =
    cleanField(lh.gstin) ||
    cleanField(organization?.companyGstin) ||
    cleanField(parsedFromBlobs.gstin);
  const resolvedCin =
    cleanField(lh.cin) ||
    cleanField(organization?.companyCin) ||
    cleanField(organization?.cinNumber) ||
    cleanField(parsedFromBlobs.cin);
  const resolvedTan =
    cleanField(lhWithOptionalTan.tan) ||
    cleanField(organization?.companyTan) ||
    cleanField(parsedFromBlobs.tan);
  const resolvedTin =
    cleanField(lh.tin) || cleanField(parsedFromBlobs.tin);
  const resolvedPan =
    cleanField(lh.pan) ||
    cleanField(organization?.companyPan) ||
    cleanField(parsedFromBlobs.pan);
  const resolvedReg =
    cleanField(lh.regNumber) || cleanField(parsedFromBlobs.reg);

  const regIdItems = [
    resolvedGstin ? `GSTIN: ${resolvedGstin}` : null,
    resolvedCin ? `CIN: ${resolvedCin}` : null,
    resolvedTan ? `TAN: ${resolvedTan}` : null,
    resolvedTin && resolvedTin !== resolvedTan ? `TIN: ${resolvedTin}` : null,
    resolvedPan ? `PAN: ${resolvedPan}` : null,
    resolvedReg ? `Reg: ${resolvedReg}` : null,
  ].filter(Boolean) as string[];

  const borderStyleObj: React.CSSProperties =
    lh.pageBorderStyle === "SUBTLE"
      ? { border: `1px solid ${lh.primaryColor}33` }
      : lh.pageBorderStyle === "DOUBLE_FRAME"
      ? {
          border: `3px double ${lh.primaryColor}`,
        }
      : lh.pageBorderStyle === "TOP_BOTTOM_ACCENT"
      ? {
          borderTop: `6px solid ${lh.primaryColor}`,
          borderBottom: `6px solid ${lh.secondaryColor}`,
        }
      : {};

  const renderDividerNode = (
    style: DividerStyle,
    cfg: LetterheadConfig["headerDivider"] | undefined,
    className = ""
  ) => {
    const spec = getDividerSpec(style, cfg, lh);
    const printSafe: React.CSSProperties = {
      WebkitPrintColorAdjust: "exact",
      printColorAdjust: "exact",
    };
    if (spec.kind === "SPLIT") {
      return (
        <div
          className={`flex w-full rounded-full overflow-hidden ${className}`}
          style={{ height: spec.height, ...printSafe }}
        >
          <div
            className="h-full"
            style={{ width: `${spec.splitPercent}%`, backgroundColor: spec.color1 }}
          />
          <div
            className="h-full"
            style={{
              width: `${100 - spec.splitPercent}%`,
              backgroundColor: spec.color2,
            }}
          />
        </div>
      );
    }
    if (spec.kind === "GRADIENT") {
      return (
        <div
          className={`w-full rounded-full ${className}`}
          style={{
            height: spec.height,
            backgroundImage: spec.backgroundImage,
            ...printSafe,
          }}
        />
      );
    }
    return (
      <div
        className={`w-full ${className}`}
        style={{ borderTop: spec.borderTop, ...printSafe }}
      />
    );
  };

  const dividerElement = lh.showHeaderDivider
    ? renderDividerNode(lh.headerDividerStyle, lh.headerDivider, "mt-3.5")
    : null;

  const iconColor = resolveContactIconColor(lh);
  const contactTextColor = lh.contactTextColor || "#475569";
  const iconPx = Math.max(8, Math.round(lh.contactIconSizePx || 12));
  const contactFontSize = `${lh.contactFontSizePx || 9.5}px`;
  const contactItems = getLetterheadContactItems(lh);
  const hasTintedHeaderBg = Boolean(
    lh.headerBgColor &&
      !["#ffffff", "#fff", "transparent"].includes(
        lh.headerBgColor.trim().toLowerCase()
      )
  );
  const hasTintedFooterBg = Boolean(
    lh.footerBgColor &&
      !["#ffffff", "#fff", "transparent"].includes(
        lh.footerBgColor.trim().toLowerCase()
      )
  );

  const ContactIcon = ({ kind }: { kind: LetterheadContactItem["kind"] }) => {
    if (!lh.showContactIcons) return null;
    const IconCmp =
      kind === "ADDRESS"
        ? MapPin
        : kind === "PHONE"
        ? Phone
        : kind === "WEBSITE"
        ? Link2
        : Mail;
    return (
      <IconCmp
        className="shrink-0"
        style={{
          width: iconPx,
          height: iconPx,
          color: iconColor,
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
        fill={kind === "ADDRESS" || kind === "EMAIL" ? `${iconColor}22` : "none"}
      />
    );
  };

  const renderDesignedHeader = () => {
    const placement = lh.showContactInHeader
      ? lh.contactPlacement || "BESIDE_HEADER"
      : "BESIDE_HEADER";
    const showBeside =
      lh.showContactInHeader && placement === "BESIDE_HEADER";
    const showStrip =
      lh.showContactInHeader &&
      (placement === "ABOVE_DIVIDER" || placement === "BELOW_DIVIDER") &&
      contactItems.length > 0;

    const companyBlock = (alignCenter = false, alignRight = false) => (
      <div
        className={
          alignCenter
            ? "text-center"
            : alignRight
            ? "text-right"
            : "text-left"
        }
      >
        <div
          className="font-extrabold tracking-tight leading-snug"
          style={{
            color: lh.primaryColor,
            fontSize: `${lh.companyNameFontSizePx || 20}px`,
          }}
        >
          <StyledBrandText
            text={lh.companyName || "Organization Name"}
            config={lh.companyNameColor}
          />
        </div>
        {lh.showTagline && lh.tagline && (
          <div
            className="font-semibold mt-0.5"
            style={{
              color: lh.secondaryColor,
              fontSize: `${lh.taglineFontSizePx || 11}px`,
            }}
          >
            <StyledBrandText text={lh.tagline} config={lh.taglineColor} />
          </div>
        )}
        {lh.showRegIdsInHeader && regIdItems.length > 0 && (
          <div
            className="mt-1 font-semibold"
            style={{
              color: lh.regIdsColor || "#64748b",
              fontSize: `${lh.regIdsFontSizePx || 9.5}px`,
            }}
          >
            {regIdItems.join("  •  ")}
          </div>
        )}
      </div>
    );

    /** Stacked contact block shown beside the company identity (classic look). */
    const contactBeside = (
      align: "left" | "right" | "center" = "right"
    ) =>
      showBeside ? (
        <div
          className={`leading-relaxed space-y-0.5 ${
            align === "center"
              ? "mt-1.5"
              : "max-w-[260px]"
          }`}
          style={{ fontSize: contactFontSize, color: contactTextColor }}
        >
          {contactItems.map((item) => (
            <div
              key={item.kind}
              className={`flex items-start gap-1.5 ${
                align === "center"
                  ? "justify-center text-center"
                  : align === "left"
                  ? "justify-start text-left"
                  : "justify-end text-right"
              }`}
            >
              {align !== "right" && (
                <span className="mt-[1px]">
                  <ContactIcon kind={item.kind} />
                </span>
              )}
              <span className={item.kind === "ADDRESS" ? "" : "font-medium"}>
                {item.text}
              </span>
              {align === "right" && (
                <span className="mt-[1px]">
                  <ContactIcon kind={item.kind} />
                </span>
              )}
            </div>
          ))}
          {lh.branchAddress && (
            <div
              className={
                align === "center"
                  ? "text-center"
                  : align === "left"
                  ? "text-left"
                  : "text-right"
              }
              style={{ opacity: 0.85 }}
            >
              Branch: {lh.branchAddress}
            </div>
          )}
        </div>
      ) : null;

    /** Single-row contact strip shown above or below the header line (reference style). */
    const contactStrip = showStrip ? (
      <div
        className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${
          placement === "BELOW_DIVIDER" ? "mt-2" : "mt-2.5"
        } ${
          lh.contactStripAlign === "LEFT"
            ? "justify-start"
            : lh.contactStripAlign === "CENTER"
            ? "justify-center"
            : lh.contactStripAlign === "RIGHT"
            ? "justify-end"
            : "justify-between"
        }`}
        style={{ fontSize: contactFontSize, color: contactTextColor }}
      >
        {contactItems.map((item) => (
          <span
            key={item.kind}
            className="inline-flex items-center gap-1.5 whitespace-normal"
          >
            <ContactIcon kind={item.kind} />
            <span className={item.kind === "ADDRESS" ? "" : "font-medium"}>
              {item.text}
            </span>
          </span>
        ))}
      </div>
    ) : null;

    const logoImg = activeLogoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={activeLogoUrl}
        alt={lh.companyName}
        style={{
          height: `${lh.logoHeightPx}px`,
          width: "auto",
          objectFit: "contain",
        }}
      />
    ) : null;

    const logoNode =
      logoImg || (lh.showLogoCaption && lh.logoCaptionText) ? (
        <div className="flex flex-col items-center shrink-0">
          {logoImg}
          {lh.showLogoCaption && lh.logoCaptionText && (
            <div
              className="mt-1 leading-tight text-center"
              style={{
                color: lh.primaryColor,
                fontWeight:
                  LOGO_CAPTION_WEIGHT_CSS[lh.logoCaptionWeight || "SEMIBOLD"],
                fontSize: `${lh.logoCaptionFontSizePx || 13}px`,
              }}
            >
              <StyledBrandText
                text={lh.logoCaptionText}
                config={
                  lh.logoCaptionUseCompanyColors !== false
                    ? lh.companyNameColor
                    : lh.logoCaptionColor
                }
              />
            </div>
          )}
        </div>
      ) : null;

    /** Compose top row + contact strip + divider depending on placement. */
    const compose = (
      topRow: React.ReactNode,
      wrapperClass: string,
      wrapperStyle: React.CSSProperties,
      includeDivider = true
    ) => (
      <div className={wrapperClass} style={wrapperStyle}>
        {topRow}
        {placement === "ABOVE_DIVIDER" && contactStrip}
        {includeDivider && dividerElement}
        {placement === "BELOW_DIVIDER" && contactStrip}
      </div>
    );

    const stdHeaderBoxClass = hasTintedHeaderBg
      ? "rounded-lg px-3 py-2"
      : "py-1";

    if (lh.headerLayout === "CENTERED_CREST") {
      return compose(
        <div className="flex flex-col items-center justify-center gap-1.5">
          {logoNode}
          {companyBlock(true, false)}
          {contactBeside("center")}
        </div>,
        stdHeaderBoxClass,
        { backgroundColor: lh.headerBgColor }
      );
    }

    if (lh.headerLayout === "LOGO_LEFT_TEXT_RIGHT") {
      return compose(
        <div className="flex items-center justify-between gap-5">
          {logoNode}
          <div className="flex flex-col items-end gap-1.5 min-w-0">
            {companyBlock(false, true)}
            {contactBeside("right")}
          </div>
        </div>,
        stdHeaderBoxClass,
        { backgroundColor: lh.headerBgColor }
      );
    }

    if (lh.headerLayout === "SPLIT_RIGHT_LOGO") {
      return compose(
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            {companyBlock(false, false)}
            {contactBeside("left")}
          </div>
          {logoNode}
        </div>,
        stdHeaderBoxClass,
        { backgroundColor: lh.headerBgColor }
      );
    }

    if (lh.headerLayout === "MODERN_RIBBON") {
      return (
        <div className="overflow-hidden rounded-lg">
          <div
            className="h-2 w-full"
            style={{
              backgroundImage: `linear-gradient(90deg, ${lh.primaryColor}, ${lh.secondaryColor})`,
            }}
          />
          {compose(
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {logoNode}
                {companyBlock(false, false)}
              </div>
              {contactBeside("right")}
            </div>,
            hasTintedHeaderBg ? "px-4 py-3" : "pt-3 pb-1.5",
            { backgroundColor: lh.headerBgColor }
          )}
        </div>
      );
    }

    if (lh.headerLayout === "EXECUTIVE_BOX") {
      return compose(
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {logoNode}
            {companyBlock(false, false)}
          </div>
          {contactBeside("right")}
        </div>,
        "rounded-xl p-3.5 border",
        {
          backgroundColor: lh.headerBgColor,
          borderColor: `${lh.primaryColor}30`,
        },
        false
      );
    }

    // Default: SPLIT_LEFT_LOGO
    return compose(
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {logoNode}
          {companyBlock(false, false)}
        </div>
        {contactBeside("right")}
      </div>,
      stdHeaderBoxClass,
      { backgroundColor: lh.headerBgColor }
    );
  };

  const renderDesignedFooter = (pageNo = 1, pageCount = 1) => {
    const addressLine =
      lh.showAddressInFooter && lh.registeredAddress
        ? lh.registeredAddress
        : null;
    const contactParts = [
      lh.phone ? `${lh.phone}${lh.altPhone ? ` / ${lh.altPhone}` : ""}` : null,
      lh.email || null,
      lh.showWebsiteInFooter && lh.website ? lh.website : null,
    ].filter(Boolean) as string[];

    const footerLabelColor = lh.footerLabelColor || "#334155";
    return (
      <div className="mt-6">
      {lh.showFooterDivider &&
        renderDividerNode(lh.footerDividerStyle || "SOLID", lh.footerDivider)}
      <div
        className={
          hasTintedFooterBg
            ? "pt-2.5 px-3 pb-2 rounded-b-lg"
            : "pt-2.5 pb-1"
        }
        style={{
          backgroundColor: lh.footerBgColor,
          color: lh.footerTextColor || "#475569",
          fontFamily: getSectionFontStack(lh.footerFontFamily),
          fontSize: `${lh.footerFontSizePx || 9}px`,
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
      >
        {lh.footerLayout === "THREE_COL_GRID" ? (
          <div className="grid grid-cols-3 gap-3 items-start">
            <div className="flex items-start gap-1.5">
              <span className="mt-0.5"><ContactIcon kind="ADDRESS" /></span>
              <span>{addressLine || lh.jurisdictionCity}</span>
            </div>
            <div className="space-y-0.5 text-center">
              {lh.phone && (
                <div className="inline-flex items-center gap-1 justify-center">
                  <ContactIcon kind="PHONE" />
                  <span>{lh.phone}</span>
                </div>
              )}
              {lh.email && (
                <div className="flex items-center gap-1 justify-center">
                  <ContactIcon kind="EMAIL" />
                  <span>{lh.email}</span>
                </div>
              )}
            </div>
            <div className="text-right space-y-0.5">
              {lh.showWebsiteInFooter && lh.website && (
                <div className="inline-flex items-center gap-1 justify-end">
                  <ContactIcon kind="WEBSITE" />
                  <span>{lh.website}</span>
                </div>
              )}
              {lh.showRegIdsInFooter && regIdItems.length > 0 && (
                <div className="truncate" style={{ opacity: 0.85 }}>
                  {regIdItems.slice(0, 2).join(" • ")}
                </div>
              )}
            </div>
          </div>
        ) : lh.footerLayout === "SPLIT_TWO_COL" ? (
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5 max-w-[60%]">
              {addressLine && (
                <div>
                  <strong style={{ color: footerLabelColor }}>Regd. Office:</strong>{" "}
                  {addressLine}
                </div>
              )}
              {lh.branchAddress && (
                <div style={{ opacity: 0.85 }}>
                  <strong style={{ color: footerLabelColor }}>Branch:</strong>{" "}
                  {lh.branchAddress}
                </div>
              )}
              {lh.showRegIdsInFooter && regIdItems.length > 0 && (
                <div style={{ opacity: 0.85 }}>{regIdItems.join("  •  ")}</div>
              )}
            </div>
            <div className="text-right space-y-0.5">
              {lh.showContactInFooter && contactParts.length > 0 && (
                <div className="font-medium" style={{ color: footerLabelColor }}>
                  {contactParts.join("  •  ")}
                </div>
              )}
              {lh.showPageNumbers && (
                <div style={{ opacity: 0.7 }}>Page {pageNo} of {pageCount}</div>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center space-y-0.5">
            {addressLine && <div>{addressLine}</div>}
            {lh.showContactInFooter && contactParts.length > 0 && (
              <div className="font-medium">{contactParts.join("  |  ")}</div>
            )}
            {lh.showRegIdsInFooter && regIdItems.length > 0 && (
              <div style={{ opacity: 0.85 }}>{regIdItems.join("  •  ")}</div>
            )}
          </div>
        )}

        {lh.showFooterNote !== false && lh.customFooterNote ? (
          <div
            className="mt-1.5 pt-1 border-t border-slate-200/70 flex items-center justify-between"
            style={{
              color: lh.footerNoteColor || "#94a3b8",
              fontStyle: lh.footerNoteItalic !== false ? "italic" : "normal",
            }}
          >
            <span>{lh.customFooterNote}</span>
            {lh.footerLayout !== "SPLIT_TWO_COL" && lh.showPageNumbers && (
              <span style={{ fontStyle: "normal" }}>Page {pageNo} of {pageCount}</span>
            )}
          </div>
        ) : (
          lh.footerLayout !== "SPLIT_TWO_COL" &&
          lh.showPageNumbers && (
            <div className="mt-1 text-right" style={{ opacity: 0.7 }}>
              Page {pageNo} of {pageCount}
            </div>
          )
        )}
      </div>
      </div>
    );
  };

  const richBlocks = parseRichDocumentBody(renderedBody || "");
  const sheetBgColor = sanitizeCssColor(lh.pageBgColor) || "#ffffff";
  const bodyAreaBgColor = sanitizeCssColor(lh.bodyBgColor);
  const hasBodyBg = Boolean(bodyAreaBgColor && bodyAreaBgColor !== "transparent");

  /* ------------------------------------------------------------------ */
  /*  FLOW UNITS — the smallest pieces that can move to the next A4 page */
  /* ------------------------------------------------------------------ */
  type FlowUnit =
    | { k: "REF" | "TITLE" | "RECIP" | "SUBJ" | "SIGN" }
    | { k: "PARA"; b: number }
    | { k: "TROW"; b: number; r: number }
    | { k: "HTML"; h: number };

  const units: FlowUnit[] = [];
  const hdgStyle = normalizeHeadingStyle(headingStyle);
  const showHeading = Boolean(documentTitle) && hdgStyle.position !== "HIDDEN";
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
  if (rdVis.showRef || rdVis.showDate) units.push({ k: "REF" });
  if (showHeading && hdgStyle.position === "TOP") units.push({ k: "TITLE" });
  if (showRecipientBlock && recipient?.name) units.push({ k: "RECIP" });
  if (showHeading && hdgStyle.position === "AFTER_RECIPIENT")
    units.push({ k: "TITLE" });
  if (subjectLine) units.push({ k: "SUBJ" });
  const hasImportedHtml =
    Array.isArray(importedHtmlBlocks) && importedHtmlBlocks.length > 0;
  if (hasImportedHtml) {
    importedHtmlBlocks!.forEach((_, h) => {
      units.push({ k: "HTML", h });
    });
  } else {
    richBlocks.forEach((blk, b) => {
      if (blk.kind === "TABLE") {
        if (blk.rows.length === 0) units.push({ k: "TROW", b, r: -1 });
        else blk.rows.forEach((_, r) => units.push({ k: "TROW", b, r }));
      } else {
        units.push({ k: "PARA", b });
      }
    });
  }
  const sigOn = lh.showSignatoryBlock !== false && showSignatoryBlock !== false;
  const effectiveShowAcceptance = Boolean(
    showCandidateAcceptance || allowRecipientESign
  );
  if (sigOn || effectiveShowAcceptance) units.push({ k: "SIGN" });

  const isBodyUnit = (u: FlowUnit) =>
    u.k === "PARA" || u.k === "TROW" || u.k === "HTML";

  const renderHeaderNode = () =>
    lh.headerMode === "NONE_PREPRINTED" ? (
      <div style={{ height: `${lh.preprintedTopMarginMm}mm` }}>
        <div className="no-print h-full w-full border border-dashed border-slate-200 rounded-lg flex items-center justify-center text-[11px] text-slate-400">
          Pre-Printed A4 Stationery Blank Header ({lh.preprintedTopMarginMm} mm)
        </div>
      </div>
    ) : lh.headerMode === "IMAGE_BANNER" && lh.headerBannerUrl ? (
      (() => {
        const bl = getBannerImageLayout(lh, "HEADER");
        return (
          <div style={cssDeclsToReactStyle(bl.wrapper)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lh.headerBannerUrl}
              alt="Letterhead Header"
              style={cssDeclsToReactStyle(bl.img)}
            />
          </div>
        );
      })()
    ) : (
      <div style={{ fontFamily: getSectionFontStack(lh.headerFontFamily) }}>
        {renderDesignedHeader()}
      </div>
    );

  const renderFooterNode = (pageNo: number, pageCount: number) =>
    lh.footerMode === "NONE_PREPRINTED" ? (
      <div className="mt-4" style={{ height: `${lh.preprintedBottomMarginMm}mm` }}>
        <div className="no-print h-full w-full border border-dashed border-slate-200 rounded-lg flex items-center justify-center text-[11px] text-slate-400">
          Pre-Printed A4 Stationery Blank Footer ({lh.preprintedBottomMarginMm} mm)
        </div>
      </div>
    ) : lh.footerMode === "IMAGE_BANNER" && lh.footerBannerUrl ? (
      (() => {
        const bl = getBannerImageLayout(lh, "FOOTER");
        return (
          <div className="mt-6">
            <div style={cssDeclsToReactStyle(bl.wrapper)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lh.footerBannerUrl}
                alt="Letterhead Footer"
                style={cssDeclsToReactStyle(bl.img)}
              />
            </div>
          </div>
        );
      })()
    ) : (
      renderDesignedFooter(pageNo, pageCount)
    );

  const renderTopUnit = (u: FlowUnit, i: number) => {
    if (u.k === "REF") {
      return (
        <div
          key={`u${i}`}
          data-unit={i}
          className="flex items-center justify-between font-semibold text-slate-700 pt-1"
          style={{ fontSize: "9.5pt" }}
        >
          {rdVis.showRef && <span>Ref No: {refNumber}</span>}
          {rdVis.showDate && (
            <span>Date: {formatReadableDate(issueDate) || issueDate}</span>
          )}
        </div>
      );
    }
    if (u.k === "TITLE") {
      return (
        (() => {
          const hr = getHeadingRender(documentTitle, hdgStyle, lh);
          return (
            <div
              key={`u${i}`}
              data-unit={i}
              style={cssDeclsToReactStyle(hr.wrapper)}
            >
              <h2
                style={{
                  ...cssDeclsToReactStyle(hr.span),
                  WebkitPrintColorAdjust: "exact",
                  printColorAdjust: "exact",
                }}
              >
                {hr.text}
              </h2>
            </div>
          );
        })()
      );
    }
    if (u.k === "RECIP" && recipient) {
      return (
        <div
          key={`u${i}`}
          data-unit={i}
          className="space-y-0.5 leading-snug"
          style={{ fontSize: "10pt" }}
        >
          <div className="font-bold" style={{ color: lh.headingColor }}>
            To,
          </div>
          <div className="font-bold" style={{ color: lh.headingColor }}>
            {honorific ? `${honorific} ` : ""}
            {recipient.name}
          </div>
          {(recipient.designation || recipient.department) && (
            <div className="text-slate-700">
              {[recipient.designation, recipient.department]
                .filter(Boolean)
                .join(" — ")}
            </div>
          )}
          {recipient.empCode && (
            <div className="text-slate-600">
              Employee / Role ID: {recipient.empCode}
              {recipient.roleLabel ? ` (${recipient.roleLabel})` : ""}
            </div>
          )}
          {recipient.address && (
            <div className="text-slate-600 max-w-sm">
              {[recipient.address, recipient.city, recipient.state, recipient.zip]
                .filter(Boolean)
                .join(", ")}
            </div>
          )}
        </div>
      );
    }
    if (u.k === "SUBJ") {
      return (
        <div
          key={`u${i}`}
          data-unit={i}
          className="font-bold py-1"
          style={{ color: lh.headingColor }}
        >
          Subject: {renderRichSegments(subjectLine || "")}
        </div>
      );
    }
    if (u.k === "SIGN") {
      return (
        <div
          key={`u${i}`}
          data-unit={i}
          className="pt-6 flex items-end justify-between gap-6"
        >
          {sigOn ? (
          <div>
            {lh.showForCompanyLine !== false && (
              <div className="font-medium text-slate-700 mb-2">
                For <strong>{lh.companyName}</strong>,
              </div>
            )}
            <div
              className="relative"
              style={{ height: lh.signAreaHeightPx || 60, minWidth: 180 }}
            >
              {lh.showSignatureImage !== false && signAssets.signatureUrl && (
                <DraggableSignAsset
                  label="Signature"
                  placement={sigPlacement}
                  intrinsicRatio={sigRatio}
                  editable={editableSignPlacement}
                  selected={selectedAsset === "signature"}
                  onSelect={() => setSelectedAsset("signature")}
                  onDeselect={() => setSelectedAsset(null)}
                  onChange={(next) => onSignPlacementChange?.("signature", next)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={signAssets.signatureUrl}
                    alt="Authorized Signature"
                    draggable={false}
                    onLoad={(e) =>
                      rememberRatio(signAssets.signatureUrl, e.currentTarget)
                    }
                    className="block h-full w-full select-none"
                    style={{ objectFit: sigPlacement.keepAspect ? "contain" : "fill" }}
                  />
                </DraggableSignAsset>
              )}
              {lh.showStamp && (
                <DraggableSignAsset
                  label="Stamp"
                  placement={stampPlacementResolved}
                  intrinsicRatio={stampRatio}
                  editable={editableSignPlacement}
                  selected={selectedAsset === "stamp"}
                  onSelect={() => setSelectedAsset("stamp")}
                  onDeselect={() => setSelectedAsset(null)}
                  onChange={(next) => onSignPlacementChange?.("stamp", next)}
                >
                  {signAssets.stampUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={signAssets.stampUrl}
                      alt="Company Seal"
                      draggable={false}
                      onLoad={(e) =>
                        rememberRatio(signAssets.stampUrl, e.currentTarget)
                      }
                      className="block h-full w-full select-none"
                      style={{
                        objectFit: stampPlacementResolved.keepAspect
                          ? "contain"
                          : "fill",
                        opacity: 0.92,
                      }}
                    />
                  ) : (
                    <div
                      className="h-full w-full rounded-full border-2 border-dashed flex items-center justify-center text-[7px] font-bold uppercase text-center leading-tight p-1 opacity-45"
                      style={{ borderColor: lh.primaryColor, color: lh.primaryColor }}
                    >
                      Official Seal
                    </div>
                  )}
                </DraggableSignAsset>
              )}
            </div>
            {lh.showSignatoryName !== false ? (
              <div
                className="font-bold border-t border-slate-400 pt-1 min-w-[180px] inline-block"
                style={{ color: lh.headingColor }}
              >
                {lh.signatoryName || "Authorized Signatory"}
              </div>
            ) : (
              <div className="border-t border-slate-400 w-[180px]" />
            )}
            {lh.showSignatoryDesignation !== false && lh.signatoryDesignation && (
              <div className="text-slate-600 text-[9pt]">
                {lh.signatoryDesignation}
              </div>
            )}
          </div>
          ) : (
            <div />
          )}

          {effectiveShowAcceptance && (
            <div className="text-left">
              {allowRecipientESign ? (
                <div
                  data-esign-slot="true"
                  className="h-12 min-w-[190px] flex items-end pb-1"
                >
                  <span className="no-print inline-flex items-center gap-1 rounded-md border border-dashed border-indigo-300 bg-indigo-50/70 px-2 py-0.5 text-[8pt] font-semibold text-indigo-700">
                    E-Sign Slot (Recipient Vault)
                  </span>
                </div>
              ) : (
                <div className="h-12" />
              )}
              <div
                className="font-bold border-t border-slate-400 pt-1 min-w-[190px]"
                style={{ color: lh.headingColor }}
              >
                {acceptanceLabel || "Accepted & Signed By Recipient"}
              </div>
              <div className="text-slate-600 text-[9pt]">
                {recipient?.name
                  ? `${honorific ? `${honorific} ` : ""}${recipient.name}`
                  : "Recipient Signature & Date"}
              </div>
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  const renderParagraph = (b: number, i: number) => {
    const blk = richBlocks[b];
    if (!blk || blk.kind !== "PARAGRAPH") return null;
    const hasParaBg = Boolean(blk.bg && blk.bg !== "transparent");
    return (
      <p
        key={`u${i}`}
        data-unit={i}
        className={hasParaBg ? "rounded-md px-3 py-2" : ""}
        style={{
          color: blk.color,
          backgroundColor: hasParaBg ? blk.bg : undefined,
          borderLeft: hasParaBg
            ? `3px solid ${blk.color || lh.primaryColor}`
            : undefined,
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
      >
        {blk.lines.map((ln, lIdx) => {
          const lineBg = ln.bg && ln.bg !== "transparent" ? ln.bg : undefined;
          return (
            <React.Fragment key={lIdx}>
              {lIdx > 0 && <br />}
              {ln.color || lineBg ? (
                <span
                  style={{
                    color: ln.color,
                    backgroundColor: lineBg,
                    padding: lineBg ? "1px 6px" : undefined,
                    borderRadius: lineBg ? "4px" : undefined,
                    display: lineBg ? "inline-block" : undefined,
                    WebkitPrintColorAdjust: "exact",
                    printColorAdjust: "exact",
                  }}
                >
                  {renderRichSegments(ln.text)}
                </span>
              ) : (
                renderRichSegments(ln.text)
              )}
            </React.Fragment>
          );
        })}
      </p>
    );
  };

  /** Renders a (possibly partial) table — header repeats on every A4 page. */
  const renderTableChunk = (
    b: number,
    rowUnits: Array<{ r: number; i: number }>,
    key: string
  ) => {
    const blk = richBlocks[b];
    if (!blk || blk.kind !== "TABLE") return null;
    const hdrColor = blk.headerColor || lh.primaryColor;
    const rowTint = blk.bg || "#f8fafc";
    const cellText = blk.textColor || lh.bodyTextColor;
    return (
      <div key={key} className="overflow-hidden my-2">
        <table
          className="w-full border-collapse text-left"
          style={{
            fontSize: "9.5pt",
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
        >
          <thead data-thead={b}>
            <tr>
              {blk.headers.map((h, hIdx) => (
                <th
                  key={hIdx}
                  className="px-2.5 py-1.5 font-bold"
                  style={{
                    backgroundColor: hdrColor,
                    color: "#ffffff",
                    border: `1px solid ${hdrColor}`,
                  }}
                >
                  {renderRichSegments(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowUnits.map(({ r, i }) =>
              r < 0 ? (
                <tr key={`u${i}`} data-unit={i} />
              ) : (
                <tr
                  key={`u${i}`}
                  data-unit={i}
                  style={{
                    backgroundColor: r % 2 === 1 ? rowTint : "#ffffff",
                    color: cellText,
                  }}
                >
                  {blk.rows[r].map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-2.5 py-1.5"
                      style={{ border: `1px solid ${hdrColor}33` }}
                    >
                      {renderRichSegments(cell)}
                    </td>
                  ))}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    );
  };

  /** Renders the flow content of one A4 page from a list of unit indices. */
  const renderPageContent = (unitIdxs: number[]) => {
    const out: React.ReactNode[] = [];
    let p = 0;
    while (p < unitIdxs.length) {
      const i = unitIdxs[p];
      const u = units[i];
      if (!u) {
        p++;
        continue;
      }
      if (!isBodyUnit(u)) {
        out.push(renderTopUnit(u, i));
        p++;
        continue;
      }
      // Group consecutive body units into one body area (keeps body bg + spacing)
      const bodyNodes: React.ReactNode[] = [];
      const startP = p;
      while (p < unitIdxs.length && units[unitIdxs[p]] && isBodyUnit(units[unitIdxs[p]])) {
        const bi = unitIdxs[p];
        const bu = units[bi];
        if (bu.k === "PARA") {
          bodyNodes.push(renderParagraph(bu.b, bi));
          p++;
        } else if (bu.k === "HTML") {
          const htmlStr = importedHtmlBlocks?.[bu.h] || "";
          bodyNodes.push(
            <div
              key={`u${bi}`}
              data-unit={bi}
              className="imported-doc-block"
              style={{
                textAlign: "initial",
                WebkitPrintColorAdjust: "exact",
                printColorAdjust: "exact",
              }}
              dangerouslySetInnerHTML={{ __html: htmlStr }}
            />
          );
          p++;
        } else if (bu.k === "TROW") {
          const tb = bu.b;
          const rows: Array<{ r: number; i: number }> = [];
          while (p < unitIdxs.length) {
            const ti = unitIdxs[p];
            const tu = units[ti];
            if (!tu || tu.k !== "TROW" || tu.b !== tb) break;
            rows.push({ r: tu.r, i: ti });
            p++;
          }
          bodyNodes.push(renderTableChunk(tb, rows, `t${tb}-${rows[0]?.i}`));
        } else {
          p++;
        }
      }
      out.push(
        <div
          key={`body-${unitIdxs[startP]}`}
          className="space-y-3"
          style={{
            textAlign: lh.textAlign,
            backgroundColor: hasBodyBg ? bodyAreaBgColor : undefined,
            padding: hasBodyBg ? "12px 14px" : undefined,
            borderRadius: hasBodyBg ? "8px" : undefined,
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
        >
          {bodyNodes}
        </div>
      );
    }
    return out;
  };

  const watermarkNode = lh.showWatermark ? (
    <div
      className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
      style={{ opacity: lh.watermarkOpacity }}
    >
      {lh.watermarkMode === "TEXT" ? (
        <div
          className="font-extrabold uppercase tracking-widest text-center -rotate-35 whitespace-nowrap"
          style={{ color: lh.primaryColor, fontSize: "56px" }}
        >
          {lh.watermarkText || lh.companyName}
        </div>
      ) : watermarkImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={watermarkImg}
          alt=""
          style={{
            width: `${lh.watermarkSizePx}px`,
            height: "auto",
            objectFit: "contain",
          }}
        />
      ) : null}
    </div>
  ) : null;

  const sheetStyle = (measuring: boolean): React.CSSProperties => ({
    width: "210mm",
    height: measuring ? "auto" : "297mm",
    boxSizing: "border-box",
    padding: `${lh.pageMarginMm}mm`,
    backgroundColor: sheetBgColor,
    fontFamily: fontStack,
    color: lh.bodyTextColor,
    fontSize: `${lh.bodyFontSizePt}pt`,
    lineHeight: lh.lineHeight,
    display: "flex",
    flexDirection: "column",
    WebkitPrintColorAdjust: "exact",
    printColorAdjust: "exact",
    ...borderStyleObj,
  });

  const renderSheet = (
    unitIdxs: number[],
    pageNo: number,
    pageCount: number,
    measuring = false
  ) => (
    <div
      key={measuring ? "measure" : `page-${pageNo}`}
      className={`relative mx-auto overflow-hidden rounded-xl border border-slate-200/90 ${
        measuring ? "" : "letterhead-print-sheet shadow-lg"
      }`}
      style={sheetStyle(measuring)}
    >
      {watermarkNode}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col">
        <div data-hdr="" style={{ display: "flow-root" }}>
          {renderHeaderNode()}
        </div>
        <div data-content="" className="mt-4 space-y-4" style={{ display: "flow-root" }}>
          {renderPageContent(unitIdxs)}
        </div>
      </div>
      <div data-ftr="" className="relative z-10" style={{ display: "flow-root" }}>
        {renderFooterNode(pageNo, pageCount)}
      </div>
    </div>
  );

  /* ------------------------------------------------------------------ */
  /*  MEASURE + PAGINATE                                                 */
  /* ------------------------------------------------------------------ */
  const allIdxs = units.map((_, i) => i);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [pages, setPages] = useState<number[][] | null>(null);
  const unitsSig = units
    .map((u) =>
      u.k === "PARA"
        ? `P${u.b}`
        : u.k === "TROW"
        ? `T${u.b}.${u.r}`
        : u.k === "HTML"
        ? `H${u.h}:${(importedHtmlBlocks?.[u.h] || "").length}`
        : u.k
    )
    .join("|");

  const computePagesRef = useRef<() => void>(() => {});
  computePagesRef.current = () => {
    const root = measureRef.current;
    if (!root) return;
    const contentEl = root.querySelector<HTMLElement>("[data-content]");
    const hdrEl = root.querySelector<HTMLElement>("[data-hdr]");
    const ftrEl = root.querySelector<HTMLElement>("[data-ftr]");
    if (!contentEl || !hdrEl || !ftrEl) return;

    const rect = contentEl.getBoundingClientRect();
    const ratio = rect.width > 0 ? contentEl.offsetWidth / rect.width : 1;
    const pos = units.map((_, i) => {
      const el = contentEl.querySelector<HTMLElement>(`[data-unit="${i}"]`);
      if (!el) return { top: 0, bottom: 0 };
      const r = el.getBoundingClientRect();
      return {
        top: (r.top - rect.top) * ratio,
        bottom: (r.bottom - rect.top) * ratio,
      };
    });
    const theadExtra: Record<number, number> = {};
    contentEl.querySelectorAll<HTMLElement>("[data-thead]").forEach((th) => {
      const b = Number(th.getAttribute("data-thead"));
      theadExtra[b] = th.getBoundingClientRect().height * ratio + 8;
    });

    const pxPerMm = 96 / 25.4;
    const borderV =
      lh.pageBorderStyle === "TOP_BOTTOM_ACCENT"
        ? 12
        : lh.pageBorderStyle === "DOUBLE_FRAME"
        ? 6
        : 2;
    const pageInner = 297 * pxPerMm - 2 * lh.pageMarginMm * pxPerMm - borderV;
    const contentGap = 16; // mt-4
    const avail = Math.max(
      120,
      pageInner - hdrEl.offsetHeight - contentGap - ftrEl.offsetHeight - 6
    );

    const result: number[][] = [];
    let current: number[] = [];
    let start = 0;
    units.forEach((u, i) => {
      const contTable =
        u.k === "TROW" &&
        i > 0 &&
        units[i - 1].k === "TROW" &&
        (units[i - 1] as { b: number }).b === u.b;
      if (current.length === 0) {
        start = pos[i].top;
        current.push(i);
        return;
      }
      if (pos[i].bottom - start > avail) {
        result.push(current);
        current = [i];
        start = pos[i].top - (contTable ? theadExtra[u.b] || 0 : 0);
        return;
      }
      current.push(i);
    });
    if (current.length) result.push(current);

    setPages((prev) =>
      prev && JSON.stringify(prev) === JSON.stringify(result) ? prev : result
    );
  };

  useIsoLayoutEffect(() => {
    computePagesRef.current();
  });

  useEffect(() => {
    const root = measureRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => computePagesRef.current());
    ro.observe(root);
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => computePagesRef.current()).catch(() => {});
    }
    return () => ro.disconnect();
  }, []);

  const validPages =
    pages &&
    pages.flat().length === units.length &&
    pages.flat().every((i) => i < units.length)
      ? pages
      : [allIdxs];

  return (
    <>
      {!compactPreview && (
        <style media="print">{`@page { size: A4 portrait; margin: 0; }`}</style>
      )}

      {/* Hidden measuring copy (true A4 width, unbounded height) */}
      <div
        aria-hidden="true"
        className="no-print"
        style={{
          position: "relative",
          height: 0,
          overflow: "hidden",
          visibility: "hidden",
          pointerEvents: "none",
        }}
        data-units-sig={unitsSig}
      >
        <div ref={measureRef} style={{ position: "absolute", top: 0, left: 0 }}>
          {renderSheet(allIdxs, 1, 1, true)}
        </div>
      </div>

      {/* Visible A4 pages — header & footer repeat on every page */}
      <div
        ref={sheetRef}
        className="letterhead-pages flex flex-col gap-6"
        onPointerDown={(e) => {
          if (
            selectedAsset &&
            !(e.target as HTMLElement).closest?.("[data-sign-asset]")
          ) {
            setSelectedAsset(null);
          }
        }}
      >
        {validPages.map((idxs, pIdx) =>
          renderSheet(idxs, pIdx + 1, validPages.length)
        )}
      </div>
    </>
  );
}
