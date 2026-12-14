"use client";

import React from "react";
import QRCode from "qrcode";
import { useWorkspaceSession } from "@/components/AppShell";
import {
  formatStateLabel,
  getStateByCode,
  numberToIndianWords,
} from "@/lib/gst-invoice-engine";
import {
  calculateInvoiceTotals,
  formatInvoiceMoney,
  invoiceAmountInWords,
  parseBankDetails,
  parseGstMeta,
  parseLineItems,
  parseStyleConfig,
  resolveInvoiceSignPlacements,
  type InvoiceRecordData,
} from "@/lib/invoice-studio";
import {
  downloadVaultDocumentAsPdf,
  ensurePdfFileName,
  renderLetterheadElementToPdf,
  triggerBlobDownload,
} from "@/lib/pdf-export";

interface InvoiceSheetPreviewProps {
  invoice: InvoiceRecordData;
  companyTagline?: string | null;
  companyWebsite?: string | null;
  sheetRef?: React.Ref<HTMLDivElement>;
}

/**
 * ISO/IEC 18004 real scannable vector QR code rendered as crisp integer SVG rects
 * with a standard 4-module white quiet zone so any phone camera / QR scanner reads it
 * reliably across Live Preview, @media print, and canvas PDF export.
 */
function ScannableQrSvg({
  payload,
  sizePx = 96,
  label = "Invoice QR Code",
}: {
  payload: string;
  sizePx?: number;
  label?: string;
}) {
  const cleanPayload = (payload || "").trim() || "SAMANVAY-INVOICE";
  const preferredEcLevel = cleanPayload.length <= 220 ? "M" : "L";

  const qr = (() => {
    try {
      return QRCode.create(cleanPayload, {
        errorCorrectionLevel: preferredEcLevel,
      });
    } catch {
      try {
        return QRCode.create(cleanPayload, { errorCorrectionLevel: "L" });
      } catch {
        return QRCode.create(cleanPayload.slice(0, 500), {
          errorCorrectionLevel: "L",
        });
      }
    }
  })();

  const matrixSize = qr.modules.size;
  const quietZone = 4;
  const totalSize = matrixSize + quietZone * 2;

  const darkModules: Array<{ x: number; y: number }> = [];
  for (let r = 0; r < matrixSize; r++) {
    for (let c = 0; c < matrixSize; c++) {
      if (qr.modules.get(r, c)) {
        darkModules.push({ x: c + quietZone, y: r + quietZone });
      }
    }
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={sizePx}
      height={sizePx}
      viewBox={`0 0 ${totalSize} ${totalSize}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
      style={{ display: "block" }}
    >
      <rect x="0" y="0" width={totalSize} height={totalSize} fill="#ffffff" />
      {darkModules.map((m) => (
        <rect
          key={`${m.x}-${m.y}`}
          x={m.x}
          y={m.y}
          width="1"
          height="1"
          fill="#000000"
        />
      ))}
    </svg>
  );
}

function formatGstDateDdMmYyyy(raw?: string | null): string {
  const s = (raw || "").trim();
  if (!s) return "";
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return s;
}

function buildUpiPaymentQrPayload(params: {
  upiId: string;
  sellerName: string;
  grandTotal: number;
  docNumber: string;
}): string {
  const pa = params.upiId.trim();
  const pn = encodeURIComponent(params.sellerName.trim() || "Merchant");
  const tr = encodeURIComponent((params.docNumber || "INV").trim());
  const tn = encodeURIComponent((params.docNumber || "Invoice").trim());
  const am = Math.max(0, params.grandTotal).toFixed(2);
  return `upi://pay?pa=${pa}&pn=${pn}&tr=${tr}&tn=${tn}&am=${am}&cu=INR`;
}

function buildInvoiceQrPayload(params: {
  signedQrCode?: string;
  sellerName: string;
  sellerGstin?: string | null;
  buyerName: string;
  buyerGstin?: string | null;
  docType: "INV" | "CRN";
  docNumber: string;
  issueDate?: string | null;
  currency: string;
  grandTotal: number;
  itemCount: number;
  mainHsnCode?: string;
  irnNumber?: string;
  irnAckNo?: string;
  irnAckDate?: string;
  upiId?: string;
}): string {
  // Priority 1: NIC Signed QR (verbatim JWT / signed string)
  const signed = (params.signedQrCode || "").trim();
  if (signed) return signed;

  const sellerGstin = (params.sellerGstin || "").trim().toUpperCase();
  const buyerGstin = (params.buyerGstin || "").trim().toUpperCase();
  const docNo = (params.docNumber || "DRAFT").trim();
  const docDt = formatGstDateDdMmYyyy(params.issueDate);
  const totInvVal = Number(params.grandTotal.toFixed(2));
  const mainHsnCode = (params.mainHsnCode || "").trim();

  // Priority 2: B2B e-Invoice NIC IRP v1.1 QR JSON structure
  if (buyerGstin) {
    const b2bPayload: Record<string, string | number> = {
      SellerGstin: sellerGstin,
      BuyerGstin: buyerGstin,
      DocNo: docNo,
      DocTyp: params.docType,
      DocDt: docDt,
      TotInvVal: totInvVal,
      ItemCnt: params.itemCount,
      MainHsnCode: mainHsnCode,
      ...(params.irnNumber?.trim() ? { Irn: params.irnNumber.trim() } : {}),
      ...(params.irnAckDate?.trim()
        ? { IrnDt: params.irnAckDate.trim() }
        : {}),
    };
    return JSON.stringify(b2bPayload);
  }

  // Priority 3: B2C Dynamic GST QR (CBIC Notification 14/2020)
  if (params.upiId?.trim()) {
    return buildUpiPaymentQrPayload({
      upiId: params.upiId,
      sellerName: params.sellerName,
      grandTotal: params.grandTotal,
      docNumber: docNo,
    });
  }

  // B2C fallback when no UPI ID is configured: compact NIC GST JSON
  return JSON.stringify({
    SellerGstin: sellerGstin,
    DocNo: docNo,
    DocTyp: params.docType,
    DocDt: docDt,
    TotInvVal: totInvVal,
    ItemCnt: params.itemCount,
    MainHsnCode: mainHsnCode,
  });
}

export default function InvoiceSheetPreview({
  invoice,
  companyTagline,
  companyWebsite,
  sheetRef,
}: InvoiceSheetPreviewProps) {
  const { formatDate } = useWorkspaceSession();
  const style = parseStyleConfig(invoice.styleConfigJson);
  const signResolved = resolveInvoiceSignPlacements(style);
  const sigPl = signResolved.signaturePlacement;
  const stampPl = signResolved.stampPlacement;
  const signSpacePx =
    typeof style.signatureSpacePx === "number" &&
    Number.isFinite(style.signatureSpacePx)
      ? Math.max(24, Math.min(140, Math.round(style.signatureSpacePx)))
      : 60;
  const items = parseLineItems(invoice.lineItemsJson);
  const bank = parseBankDetails(invoice.bankDetailsJson);
  const gstMeta = parseGstMeta(
    invoice.gstMetaJson,
    invoice.docType,
    invoice.taxMode
  );
  const isGstInvoice =
    gstMeta.gstEnabled !== false &&
    String(invoice.taxMode || "").toUpperCase() !== "NONE";
  const totals = calculateInvoiceTotals({
    items,
    taxMode: isGstInvoice ? invoice.taxMode : "NONE",
    shippingAmount: invoice.shippingAmount,
    tdsPercent: invoice.tdsPercent,
    amountPaid: invoice.amountPaid,
    enableRoundOff: Boolean(gstMeta.enableRoundOff),
  });

  const baseFontClass =
    style.fontScale === "SM"
      ? "text-[11px]"
      : style.fontScale === "LG"
      ? "text-[13px]"
      : "text-[12px]";
  const cellPad =
    style.density === "COMPACT"
      ? "py-1.5 px-2"
      : style.density === "SPACIOUS"
      ? "py-3 px-3"
      : "py-2 px-2.5";

  const isSidebar = style.layoutPreset === "CREATIVE_SIDEBAR";
  const isBoxedGrid = style.borderStyle === "GRID";
  const isBoldBorder = style.borderStyle === "BOLD";
  const isDarkHeader =
    style.layoutPreset === "EXECUTIVE_DARK_BAND" ||
    style.headerBgColor.toLowerCase() === "#0f172a" ||
    style.headerBgColor.toLowerCase() === "#1e293b";

  const headerText = isDarkHeader ? "#ffffff" : style.headerTextColor;
  const headerSubText = isDarkHeader ? "#cbd5e1" : "#475569";

  const isCreditNote = gstMeta.docType === "CRN";
  const rawHeading = (style.documentHeading || "").trim();
  const isDefaultTaxHeading =
    !rawHeading || rawHeading.toUpperCase() === "TAX INVOICE";
  const isDefaultCrnHeading =
    isDefaultTaxHeading ||
    (!isGstInvoice && rawHeading.toUpperCase() === "INVOICE");
  const displayedHeading = isCreditNote
    ? isDefaultCrnHeading
      ? "CREDIT NOTE"
      : rawHeading
    : !isGstInvoice && isDefaultTaxHeading
    ? "INVOICE"
    : rawHeading || "TAX INVOICE";
  const showCreditNoteBadge =
    isCreditNote && displayedHeading.toUpperCase() !== "CREDIT NOTE";

  const normalizedTaxMode = isGstInvoice
    ? String(invoice.taxMode || "CGST_SGST").toUpperCase()
    : "NONE";
  const hasGstContext =
    isGstInvoice &&
    Boolean(
      invoice.gstMetaJson ||
        isCreditNote ||
        invoice.billerGstin?.trim() ||
        invoice.recipientGstin?.trim() ||
        gstMeta.sellerStateCode?.trim() ||
        gstMeta.buyerStateCode?.trim() ||
        gstMeta.sellerPinCode?.trim() ||
        gstMeta.buyerPinCode?.trim() ||
        gstMeta.reverseCharge ||
        normalizedTaxMode === "CGST_SGST" ||
        normalizedTaxMode === "IGST"
    );

  const isB2B =
    isGstInvoice &&
    Boolean(invoice.recipientGstin?.trim()) &&
    normalizedTaxMode !== "NONE";

  const showGstQrBox =
    isGstInvoice &&
    gstMeta.showQrCode !== false &&
    style.showQrCode !== false;

  const isB2cDynamicUpiQr = Boolean(
    !isB2B && !gstMeta.signedQrCode?.trim() && bank.upiId.trim()
  );

  const mainHsnCode =
    items.find((it) => String(it.hsnSac || "").trim() !== "")?.hsnSac.trim() ||
    "";

  const invoiceQrPayload = buildInvoiceQrPayload({
    signedQrCode: gstMeta.signedQrCode,
    sellerName: invoice.billerCompany || invoice.billerName || "",
    sellerGstin: invoice.billerGstin,
    buyerName: invoice.recipientCompany || invoice.recipientName || "",
    buyerGstin: invoice.recipientGstin,
    docType: gstMeta.docType,
    docNumber: invoice.invoiceNumber || "DRAFT",
    issueDate: invoice.issueDate,
    currency: invoice.currency || "INR",
    grandTotal: totals.grandTotal,
    itemCount: items.length,
    mainHsnCode,
    irnNumber: gstMeta.irnNumber,
    irnAckNo: gstMeta.irnAckNo,
    irnAckDate: gstMeta.irnAckDate,
    upiId: bank.upiId,
  });

  const showUpiPaymentQr = Boolean(
    gstMeta.showQrCode !== false &&
      style.showQrCode !== false &&
      style.showUpiQrHint &&
      bank.upiId.trim()
  );
  const upiQrPayload = showUpiPaymentQr
    ? buildUpiPaymentQrPayload({
        upiId: bank.upiId,
        sellerName: invoice.billerCompany || invoice.billerName || "Merchant",
        grandTotal: totals.grandTotal,
        docNumber: invoice.invoiceNumber || "DRAFT",
      })
    : "";

  const legalName = (invoice.billerCompany || invoice.billerName || "").trim();
  const tradeName = (gstMeta.sellerTradeName || "").trim();
  const showSellerTradeName =
    Boolean(tradeName) && tradeName.toLowerCase() !== legalName.toLowerCase();

  const sellerStateLabel =
    isGstInvoice && gstMeta.sellerStateCode?.trim()
      ? formatStateLabel(gstMeta.sellerStateCode)
      : "";
  const buyerStateLabel =
    isGstInvoice && gstMeta.buyerStateCode?.trim()
      ? formatStateLabel(gstMeta.buyerStateCode)
      : "";
  const sellerPinDisplay = isGstInvoice ? gstMeta.sellerPinCode : "";
  const buyerPinDisplay = isGstInvoice ? gstMeta.buyerPinCode : "";

  const placeOfSupplyDisplay = (() => {
    if (!isGstInvoice) return "";
    const rawPos = (invoice.placeOfSupply || "").trim();
    if (rawPos) {
      if (
        gstMeta.buyerStateCode &&
        !rawPos.includes(gstMeta.buyerStateCode)
      ) {
        const st = getStateByCode(gstMeta.buyerStateCode);
        return st ? `${st.code}-${st.name}` : `${rawPos} (${gstMeta.buyerStateCode})`;
      }
      return rawPos;
    }
    return buyerStateLabel;
  })();

  const hasShippingAddress =
    gstMeta.buyerSameAsBilling === false &&
    Boolean(gstMeta.buyerShippingAddress?.trim());

  const hasRealHsn = items.some((it) => String(it.hsnSac || "").trim() !== "");
  const showHsnSummary =
    isGstInvoice &&
    totals.hsnSummary.length > 0 &&
    hasRealHsn &&
    (normalizedTaxMode === "CGST_SGST" || normalizedTaxMode === "IGST");

  const nonZeroTaxRates = Array.from(
    new Set(
      totals.rows
        .map((r) => Number(r.taxPercent || 0))
        .filter((p) => p > 0)
    )
  );
  const uniformGstRate =
    nonZeroTaxRates.length === 1 ? nonZeroTaxRates[0] : null;

  const amountInWordsText =
    String(invoice.currency || "INR").toUpperCase() === "INR"
      ? numberToIndianWords(totals.grandTotal)
      : invoiceAmountInWords(totals.grandTotal, invoice.currency);

  const headerFlexJustify =
    style.logoPosition === "CENTER"
      ? "justify-center"
      : style.logoPosition === "RIGHT"
      ? "justify-end"
      : "justify-start";

  const hasIrnFields = Boolean(
    gstMeta.irnNumber?.trim() ||
      gstMeta.irnAckNo?.trim() ||
      gstMeta.irnAckDate?.trim()
  );

  const hsnTotals = totals.hsnSummary.reduce(
    (acc, row) => ({
      taxableAmount: acc.taxableAmount + row.taxableAmount,
      cgst: acc.cgst + row.cgst,
      sgst: acc.sgst + row.sgst,
      igst: acc.igst + row.igst,
      totalTax: acc.totalTax + row.totalTax,
    }),
    { taxableAmount: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 }
  );

  return (
    <div
      ref={sheetRef}
      style={{
        width: "210mm",
        minHeight: "297mm",
        fontFamily: style.fontFamily,
        boxSizing: "border-box",
      }}
      className={`letterhead-print-sheet relative bg-white text-slate-900 shadow-md mx-auto overflow-hidden flex flex-col ${baseFontClass}`}
    >
      {/* Creative Sidebar Vertical Accent */}
      {isSidebar && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: "12px",
            background: `linear-gradient(180deg, ${style.primaryColor}, ${style.accentColor})`,
          }}
        />
      )}

      {/* Top Accent Bar for Modern Stripe */}
      {style.layoutPreset === "MODERN_STRIPE" && (
        <div
          style={{
            height: "10px",
            width: "100%",
            background: `linear-gradient(90deg, ${style.primaryColor}, ${style.accentColor})`,
          }}
        />
      )}

      {/* Optional Watermark */}
      {style.watermarkText.trim() !== "" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 0,
          }}
        >
          <div
            style={{
              transform: "rotate(-32deg)",
              fontSize: "64px",
              fontWeight: 900,
              letterSpacing: "0.18em",
              color: style.primaryColor,
              opacity: style.watermarkOpacity || 0.06,
              textTransform: "uppercase",
              whiteSpace: "nowrap",
            }}
          >
            {style.watermarkText}
          </div>
        </div>
      )}

      {/* Header Masthead */}
      <div
        style={{
          backgroundColor: style.headerBgColor,
          color: headerText,
          paddingLeft: isSidebar ? "32px" : "28px",
          paddingRight: "28px",
          paddingTop: "22px",
          paddingBottom: "18px",
          borderBottom: `${isBoldBorder ? "3px" : "2px"} solid ${
            style.primaryColor
          }`,
        }}
        className="relative z-10"
      >
        <div
          className={`flex gap-4 ${
            style.logoPosition === "CENTER"
              ? "flex-col items-center text-center"
              : style.logoPosition === "RIGHT"
              ? "flex-row-reverse justify-between items-start text-right"
              : "flex-row justify-between items-start text-left"
          }`}
        >
          {/* Brand Info + Logo */}
          <div
            className={`flex gap-3.5 ${
              style.logoPosition === "CENTER"
                ? "flex-col items-center"
                : style.logoPosition === "RIGHT"
                ? "flex-row-reverse items-start"
                : "flex-row items-start"
            }`}
          >
            {style.showLogo && invoice.billerLogo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={invoice.billerLogo}
                alt="Brand Logo"
                style={{
                  width: `${style.logoWidthPx}px`,
                  maxHeight: "84px",
                  objectFit: "contain",
                }}
              />
            )}
            <div className="space-y-0.5 max-w-[340px]">
              <div
                style={{ color: headerText }}
                className="text-[19px] font-extrabold tracking-tight leading-tight"
              >
                {invoice.billerCompany || invoice.billerName}
              </div>
              {showSellerTradeName && (
                <div
                  style={{ color: headerSubText }}
                  className="text-[10.5px] font-semibold"
                >
                  Trade Name: {tradeName}
                </div>
              )}
              {invoice.billerCompany &&
                invoice.billerName &&
                invoice.billerCompany !== invoice.billerName &&
                invoice.billerName.trim().toLowerCase() !==
                  tradeName.toLowerCase() && (
                  <div
                    style={{ color: headerSubText }}
                    className="text-[11px] font-semibold"
                  >
                    {invoice.billerName}
                  </div>
                )}
              {style.showTagline && companyTagline && (
                <div
                  style={{ color: style.accentColor }}
                  className="text-[11px] font-semibold"
                >
                  {companyTagline}
                </div>
              )}
              {invoice.billerAddress && (
                <div
                  style={{ color: headerSubText }}
                  className="text-[10.5px] leading-snug whitespace-pre-line pt-0.5"
                >
                  {invoice.billerAddress}
                </div>
              )}
              {(sellerStateLabel || sellerPinDisplay) && (
                <div
                  style={{ color: headerSubText }}
                  className={`text-[10px] flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5 ${headerFlexJustify}`}
                >
                  {sellerStateLabel && (
                    <span>
                      State:{" "}
                      <strong style={{ color: headerText }}>
                        {sellerStateLabel}
                      </strong>
                    </span>
                  )}
                  {sellerPinDisplay && (
                    <span>
                      PIN:{" "}
                      <strong style={{ color: headerText }}>
                        {sellerPinDisplay}
                      </strong>
                    </span>
                  )}
                </div>
              )}
              <div
                style={{ color: headerSubText }}
                className={`text-[10px] flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5 ${headerFlexJustify}`}
              >
                {invoice.billerPhone && <span>Ph: {invoice.billerPhone}</span>}
                {invoice.billerEmail && <span>{invoice.billerEmail}</span>}
                {companyWebsite && <span>{companyWebsite}</span>}
              </div>
              <div
                style={{ color: headerText }}
                className={`text-[10px] font-semibold flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5 ${headerFlexJustify}`}
              >
                {isGstInvoice && style.showGstin && invoice.billerGstin && (
                  <span>GST: {invoice.billerGstin}</span>
                )}
                {style.showCin && invoice.billerCin && (
                  <span>CIN: {invoice.billerCin}</span>
                )}
                {style.showPan && invoice.billerPan && (
                  <span>PAN: {invoice.billerPan}</span>
                )}
              </div>
            </div>
          </div>

          {/* Invoice / Credit Note Badge & Key Metadata */}
          <div
            className={`shrink-0 ${
              style.logoPosition === "CENTER"
                ? "text-center mt-2"
                : style.logoPosition === "RIGHT"
                ? "text-left"
                : "text-right"
            }`}
          >
            <div
              className={`flex items-center gap-2 ${
                style.logoPosition === "CENTER"
                  ? "justify-center"
                  : style.logoPosition === "RIGHT"
                  ? "justify-start"
                  : "justify-end"
              }`}
            >
              {showCreditNoteBadge && (
                <span
                  style={{
                    backgroundColor: isDarkHeader
                      ? "rgba(255,255,255,0.16)"
                      : `${style.primaryColor}15`,
                    color: isDarkHeader ? "#ffffff" : style.primaryColor,
                    borderColor: isDarkHeader
                      ? "rgba(255,255,255,0.35)"
                      : `${style.primaryColor}45`,
                  }}
                  className="inline-block px-2 py-0.5 rounded border text-[9px] font-extrabold tracking-widest uppercase"
                >
                  CREDIT NOTE
                </span>
              )}
              <div
                style={{
                  color: isDarkHeader ? "#ffffff" : style.primaryColor,
                }}
                className="text-[22px] font-black tracking-wider uppercase leading-none"
              >
                {displayedHeading}
              </div>
            </div>
            <div
              style={{
                backgroundColor: isDarkHeader
                  ? "rgba(255,255,255,0.12)"
                  : "#ffffff",
                borderColor: style.primaryColor,
              }}
              className="mt-2.5 inline-block rounded-lg border px-3 py-2 text-left space-y-1 min-w-[215px]"
            >
              <div className="flex justify-between gap-4 text-[11px]">
                <span style={{ color: headerSubText }}>
                  {isCreditNote ? "Credit Note No:" : "Invoice No:"}
                </span>
                <span
                  style={{ color: headerText }}
                  className="font-extrabold font-mono"
                >
                  {invoice.invoiceNumber || "DRAFT"}
                </span>
              </div>
              <div className="flex justify-between gap-4 text-[11px]">
                <span style={{ color: headerSubText }}>
                  {isCreditNote ? "Note Date:" : "Issue Date:"}
                </span>
                <span style={{ color: headerText }} className="font-bold">
                  {formatDate(invoice.issueDate)}
                </span>
              </div>
              {invoice.dueDate && (
                <div className="flex justify-between gap-4 text-[11px]">
                  <span style={{ color: headerSubText }}>Due Date:</span>
                  <span style={{ color: headerText }} className="font-bold">
                    {formatDate(invoice.dueDate)}
                  </span>
                </div>
              )}
              {style.showPoNumber && invoice.poNumber && (
                <div className="flex justify-between gap-4 text-[11px]">
                  <span style={{ color: headerSubText }}>PO / Ref No:</span>
                  <span style={{ color: headerText }} className="font-bold">
                    {invoice.poNumber}
                  </span>
                </div>
              )}
              {isGstInvoice && style.showPlaceOfSupply && placeOfSupplyDisplay && (
                <div className="flex justify-between gap-4 text-[11px]">
                  <span style={{ color: headerSubText }}>Place of Supply:</span>
                  <span style={{ color: headerText }} className="font-bold">
                    {placeOfSupplyDisplay}
                  </span>
                </div>
              )}
              {hasGstContext && (
                <div className="flex justify-between gap-4 text-[11px]">
                  <span style={{ color: headerSubText }}>Reverse Charge:</span>
                  <span style={{ color: headerText }} className="font-bold">
                    {gstMeta.reverseCharge ? "Yes" : "No"}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* GST Invoice QR Code Box (B2B e-Invoice IRN or B2C GST Verification QR) */}
        {showGstQrBox && (
          <div
            style={{
              backgroundColor: isDarkHeader
                ? "rgba(255,255,255,0.10)"
                : "#ffffff",
              borderColor: isDarkHeader
                ? "rgba(255,255,255,0.24)"
                : `${style.primaryColor}38`,
            }}
            className="mt-3 rounded-lg border px-3 py-2 flex items-center justify-between gap-3"
          >
            {isB2B ? (
              <div className="min-w-0 flex-1 space-y-0.5 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    style={{
                      backgroundColor: isDarkHeader
                        ? "rgba(255,255,255,0.18)"
                        : `${style.primaryColor}14`,
                      color: isDarkHeader ? "#ffffff" : style.primaryColor,
                    }}
                    className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider"
                  >
                    e-Invoice B2B
                  </span>
                  <span
                    style={{ color: headerText }}
                    className="text-[10.5px] font-bold"
                  >
                    {hasIrnFields
                      ? "NIC IRP v1.1 — IRN & Acknowledgement Details"
                      : "e-Invoice IRN & Scannable QR Code (NIC IRP v1.1)"}
                  </span>
                </div>
                {hasIrnFields ? (
                  <div
                    style={{ color: headerSubText }}
                    className="text-[9.5px] space-y-0.5 pt-0.5"
                  >
                    {gstMeta.irnNumber && (
                      <div className="break-all">
                        <span>IRN: </span>
                        <span
                          style={{ color: headerText }}
                          className="font-mono font-bold"
                        >
                          {gstMeta.irnNumber}
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                      {gstMeta.irnAckNo && (
                        <span>
                          Ack No:{" "}
                          <strong
                            style={{ color: headerText }}
                            className="font-mono"
                          >
                            {gstMeta.irnAckNo}
                          </strong>
                        </span>
                      )}
                      {gstMeta.irnAckDate && (
                        <span>
                          Ack Date:{" "}
                          <strong style={{ color: headerText }}>
                            {gstMeta.irnAckDate}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div style={{ color: headerSubText }} className="text-[9.5px]">
                    Scan QR for invoice summary. IRN (64-char hash), Ack No. &amp;
                    Ack Date populate upon uploading JSON to NIC e-Invoice Portal
                    (IRP v1.1).
                  </div>
                )}
              </div>
            ) : (
              <div className="min-w-0 flex-1 space-y-0.5 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    style={{
                      backgroundColor: isDarkHeader
                        ? "rgba(255,255,255,0.18)"
                        : `${style.primaryColor}14`,
                      color: isDarkHeader ? "#ffffff" : style.primaryColor,
                    }}
                    className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider"
                  >
                    {isB2cDynamicUpiQr
                      ? "B2C Dynamic GST UPI QR (CBIC)"
                      : "GST Invoice QR"}
                  </span>
                  <span
                    style={{ color: headerText }}
                    className="text-[10.5px] font-bold"
                  >
                    {isB2cDynamicUpiQr
                      ? "Dynamic UPI Payment & GST Verification QR"
                      : "Scannable GST Invoice Verification Code"}
                  </span>
                </div>
                <div
                  style={{ color: headerSubText }}
                  className="text-[9.5px] flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5"
                >
                  <span>
                    Doc:{" "}
                    <strong style={{ color: headerText }} className="font-mono">
                      {invoice.invoiceNumber || "DRAFT"}
                    </strong>
                  </span>
                  {invoice.billerGstin?.trim() && (
                    <span>
                      Seller GST:{" "}
                      <strong
                        style={{ color: headerText }}
                        className="font-mono"
                      >
                        {invoice.billerGstin.trim().toUpperCase()}
                      </strong>
                    </span>
                  )}
                  <span>
                    Total:{" "}
                    <strong style={{ color: headerText }} className="font-mono">
                      {formatInvoiceMoney(totals.grandTotal, invoice.currency)}
                    </strong>
                  </span>
                </div>
              </div>
            )}
            <div className="shrink-0 flex flex-col items-center">
              <div className="p-0.5 bg-white rounded border border-slate-300">
                <ScannableQrSvg
                  payload={invoiceQrPayload}
                  sizePx={96}
                  label={
                    isB2B
                      ? "e-Invoice Scannable QR Code"
                      : isB2cDynamicUpiQr
                      ? "B2C Dynamic GST UPI QR (CBIC)"
                      : "GST Invoice QR"
                  }
                />
              </div>
              <span
                style={{ color: headerSubText }}
                className="text-[8px] font-semibold uppercase tracking-wider mt-0.5"
              >
                {gstMeta.signedQrCode?.trim()
                  ? "Signed QR"
                  : isB2B
                  ? "Invoice QR"
                  : isB2cDynamicUpiQr
                  ? "SCAN TO PAY"
                  : "GST Invoice QR"}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Content Body */}
      <div
        style={{
          paddingLeft: isSidebar ? "32px" : "28px",
          paddingRight: "28px",
          paddingTop: "16px",
          paddingBottom: "22px",
        }}
        className="relative z-10 flex-1 flex flex-col justify-between gap-4"
      >
        <div className="space-y-3.5">
          {/* Credit Note Reference Strip */}
          {isCreditNote &&
            (gstMeta.originalInvoiceNumber ||
              gstMeta.originalInvoiceDate ||
              gstMeta.creditNoteReason) && (
              <div
                style={{
                  borderColor: isBoxedGrid
                    ? "#64748b"
                    : `${style.primaryColor}38`,
                  backgroundColor: `${style.primaryColor}08`,
                }}
                className="rounded-lg border px-3.5 py-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-[10.5px]"
              >
                <span
                  style={{ color: style.primaryColor }}
                  className="font-extrabold uppercase tracking-wider text-[9.5px]"
                >
                  Original Invoice Reference
                </span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-slate-700">
                  {gstMeta.originalInvoiceNumber && (
                    <span>
                      <span className="text-slate-500">Orig. Invoice No:</span>{" "}
                      <strong className="font-mono text-slate-900">
                        {gstMeta.originalInvoiceNumber}
                      </strong>
                    </span>
                  )}
                  {gstMeta.originalInvoiceDate && (
                    <span>
                      <span className="text-slate-500">Orig. Date:</span>{" "}
                      <strong className="text-slate-900">
                        {formatDate(gstMeta.originalInvoiceDate)}
                      </strong>
                    </span>
                  )}
                  {gstMeta.creditNoteReason && (
                    <span>
                      <span className="text-slate-500">Reason:</span>{" "}
                      <strong className="text-slate-900">
                        {gstMeta.creditNoteReason}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            )}

          {/* Bill To + Optional Ship To + Total Strip */}
          <div
            className={`grid grid-cols-12 gap-4 rounded-xl p-3.5 ${
              isBoxedGrid
                ? "border border-slate-400"
                : "border border-slate-200 bg-slate-50/70"
            }`}
          >
            <div
              className={`${
                hasShippingAddress ? "col-span-5" : "col-span-8"
              } flex items-start gap-3`}
            >
              {style.showClientLogo && invoice.recipientLogo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={invoice.recipientLogo}
                  alt="Client Logo"
                  className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-1 shrink-0"
                />
              )}
              <div className="space-y-0.5 min-w-0">
                <div
                  style={{ color: style.primaryColor }}
                  className="text-[10px] font-extrabold uppercase tracking-wider"
                >
                  {invoice.kind === "RAISED"
                    ? "Billed To (Organization)"
                    : "Bill To (Client / Recipient)"}
                </div>
                <div className="text-[14px] font-extrabold text-slate-900">
                  {invoice.recipientCompany || invoice.recipientName}
                </div>
                {invoice.recipientCompany &&
                  invoice.recipientName &&
                  invoice.recipientCompany !== invoice.recipientName && (
                    <div className="text-[11px] font-semibold text-slate-700">
                      Attn: {invoice.recipientName}
                    </div>
                  )}
                {invoice.recipientAddress && (
                  <div className="text-[11px] text-slate-600 whitespace-pre-line">
                    {invoice.recipientAddress}
                  </div>
                )}
                <div className="text-[10.5px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5">
                  {buyerStateLabel && (
                    <span>
                      State:{" "}
                      <strong className="text-slate-800">
                        {buyerStateLabel}
                      </strong>
                    </span>
                  )}
                  {buyerPinDisplay && (
                    <span>
                      PIN:{" "}
                      <strong className="text-slate-800">
                        {buyerPinDisplay}
                      </strong>
                    </span>
                  )}
                  {invoice.recipientPhone && (
                    <span>Ph: {invoice.recipientPhone}</span>
                  )}
                  {invoice.recipientEmail && (
                    <span>{invoice.recipientEmail}</span>
                  )}
                  {isGstInvoice && style.showGstin && invoice.recipientGstin && (
                    <span className="font-semibold text-slate-800">
                      GST: {invoice.recipientGstin}
                    </span>
                  )}
                  {style.showCin && invoice.recipientCin && (
                    <span className="font-semibold text-slate-800">
                      CIN: {invoice.recipientCin}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {hasShippingAddress && (
              <div className="col-span-4 border-l border-slate-200 pl-3.5 space-y-0.5 min-w-0">
                <div
                  style={{ color: style.primaryColor }}
                  className="text-[10px] font-extrabold uppercase tracking-wider"
                >
                  Ship To (Shipping Address)
                </div>
                <div className="text-[12px] font-bold text-slate-900">
                  {invoice.recipientCompany || invoice.recipientName}
                </div>
                <div className="text-[11px] text-slate-600 whitespace-pre-line">
                  {gstMeta.buyerShippingAddress}
                </div>
                {(buyerStateLabel || buyerPinDisplay) && (
                  <div className="text-[10px] text-slate-600 flex flex-wrap gap-x-2.5 pt-0.5">
                    {buyerStateLabel && <span>State: {buyerStateLabel}</span>}
                    {buyerPinDisplay && <span>PIN: {buyerPinDisplay}</span>}
                  </div>
                )}
              </div>
            )}

            <div
              className={`${
                hasShippingAddress ? "col-span-3" : "col-span-4"
              } text-right flex flex-col justify-between`}
            >
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {isCreditNote ? "Credit Note Value" : "Invoice Total Due"}
                </div>
                <div
                  style={{ color: style.primaryColor }}
                  className="text-[20px] font-black tracking-tight"
                >
                  {formatInvoiceMoney(
                    isCreditNote ? totals.grandTotal : totals.balanceDue,
                    invoice.currency
                  )}
                </div>
                <div className="text-[10px] font-semibold text-slate-500">
                  Status: {invoice.status}
                </div>
              </div>
            </div>
          </div>

          {style.showSubject && invoice.subject && (
            <div className="px-1 text-[11.5px]">
              <span className="font-bold text-slate-700">Subject: </span>
              <span className="font-semibold text-slate-900">
                {invoice.subject}
              </span>
            </div>
          )}

          {/* Line Items Table */}
          <div
            className={`overflow-hidden rounded-lg ${
              isBoxedGrid || isBoldBorder
                ? "border border-slate-500"
                : "border border-slate-200"
            }`}
          >
            <table className="w-full border-collapse text-left">
              <thead>
                <tr
                  style={{
                    backgroundColor: style.tableHeaderBg,
                    color: style.tableHeaderTextColor,
                  }}
                >
                  <th className={`${cellPad} font-bold w-8 text-center`}>#</th>
                  <th className={`${cellPad} font-bold`}>
                    Item &amp; Description
                  </th>
                  {isGstInvoice && style.showHsnSac && (
                    <th className={`${cellPad} font-bold w-20 text-center`}>
                      HSN/SAC
                    </th>
                  )}
                  <th className={`${cellPad} font-bold w-16 text-right`}>
                    Qty
                  </th>
                  <th className={`${cellPad} font-bold w-24 text-right`}>
                    Rate
                  </th>
                  {style.showDiscountCol && (
                    <th className={`${cellPad} font-bold w-20 text-right`}>
                      Disc
                    </th>
                  )}
                  {isGstInvoice && style.showTaxCol && (
                    <th className={`${cellPad} font-bold w-16 text-right`}>
                      Tax %
                    </th>
                  )}
                  <th className={`${cellPad} font-bold w-28 text-right`}>
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {totals.rows.map((r, idx) => (
                  <tr
                    key={r.id}
                    style={{
                      backgroundColor:
                        style.zebraRows && idx % 2 === 1 ? "#f8fafc" : "#ffffff",
                    }}
                    className={
                      isBoxedGrid
                        ? "[&>td]:border-r [&>td]:border-slate-300 last:[&>td]:border-r-0"
                        : ""
                    }
                  >
                    <td className={`${cellPad} text-center text-slate-500`}>
                      {idx + 1}
                    </td>
                    <td className={`${cellPad} font-medium text-slate-900`}>
                      {r.description || "Service / Item"}
                    </td>
                    {isGstInvoice && style.showHsnSac && (
                      <td
                        className={`${cellPad} text-center font-mono text-[10.5px] text-slate-600`}
                      >
                        {r.hsnSac || "—"}
                      </td>
                    )}
                    <td className={`${cellPad} text-right`}>
                      {r.quantity} {r.unit}
                    </td>
                    <td className={`${cellPad} text-right font-mono`}>
                      {formatInvoiceMoney(r.rate, invoice.currency)}
                    </td>
                    {style.showDiscountCol && (
                      <td className={`${cellPad} text-right font-mono`}>
                        {r.discountMode === "AMOUNT"
                          ? r.discountAmount > 0
                            ? formatInvoiceMoney(
                                r.discountAmount,
                                invoice.currency
                              )
                            : "—"
                          : r.discountPercent > 0
                          ? `${r.discountPercent}%`
                          : "—"}
                      </td>
                    )}
                    {isGstInvoice && style.showTaxCol && (
                      <td className={`${cellPad} text-right`}>
                        {normalizedTaxMode === "NONE"
                          ? "0%"
                          : `${r.taxPercent}%`}
                      </td>
                    )}
                    <td className={`${cellPad} text-right font-bold font-mono`}>
                      {formatInvoiceMoney(r.lineTotal, invoice.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Summary & Amount in Words Row */}
          <div className="grid grid-cols-12 gap-5 items-start pt-1">
            {/* Left: Amount in words & Bank */}
            <div className="col-span-7 space-y-3">
              {style.showAmountInWords && (
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {isCreditNote
                      ? "Total Credit Note Amount (In Words)"
                      : "Total Invoice Amount (In Words)"}
                  </div>
                  <div className="text-[11.5px] font-bold text-slate-900 mt-0.5">
                    {amountInWordsText}
                  </div>
                </div>
              )}

              {style.showBankDetails &&
                (bank.bankName || bank.accountNo || bank.upiId) && (
                  <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div
                        style={{ color: style.primaryColor }}
                        className="text-[10px] font-extrabold uppercase tracking-wider"
                      >
                        Bank &amp; Remittance Details
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px] text-slate-700">
                        {bank.bankName && (
                          <div>
                            <span className="text-slate-500">Bank:</span>{" "}
                            <span className="font-semibold">{bank.bankName}</span>
                          </div>
                        )}
                        {bank.accountNo && (
                          <div>
                            <span className="text-slate-500">A/C No:</span>{" "}
                            <span className="font-mono font-bold">
                              {bank.accountNo}
                            </span>
                          </div>
                        )}
                        {bank.ifsc && (
                          <div>
                            <span className="text-slate-500">IFSC:</span>{" "}
                            <span className="font-mono font-semibold">
                              {bank.ifsc}
                            </span>
                          </div>
                        )}
                        {bank.branch && (
                          <div>
                            <span className="text-slate-500">Branch:</span>{" "}
                            <span>{bank.branch}</span>
                          </div>
                        )}
                        {style.showUpiQrHint && bank.upiId && (
                          <div className="col-span-2 pt-0.5">
                            <span className="text-slate-500">UPI ID:</span>{" "}
                            <span className="font-mono font-bold text-indigo-700">
                              {bank.upiId}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    {showUpiPaymentQr && upiQrPayload && (
                      <div className="shrink-0 flex flex-col items-center">
                        <div className="p-0.5 bg-white rounded border border-slate-200">
                          <ScannableQrSvg
                            payload={upiQrPayload}
                            sizePx={76}
                            label="UPI Payment QR Code"
                          />
                        </div>
                        <span className="text-[8px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                          UPI Pay
                        </span>
                      </div>
                    )}
                  </div>
                )}
            </div>

            {/* Right: Totals Ledger */}
            <div className="col-span-5 rounded-xl border border-slate-200 overflow-hidden bg-white">
              <div className="divide-y divide-slate-100 text-[11px]">
                <div className="flex justify-between px-3 py-1.5">
                  <span className="text-slate-600">Subtotal</span>
                  <span className="font-mono font-semibold">
                    {formatInvoiceMoney(totals.subtotal, invoice.currency)}
                  </span>
                </div>
                {totals.discountTotal > 0 && (
                  <>
                    <div className="flex justify-between px-3 py-1.5 text-emerald-700">
                      <span>Discount</span>
                      <span className="font-mono font-semibold">
                        -
                        {formatInvoiceMoney(
                          totals.discountTotal,
                          invoice.currency
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 bg-slate-50/70">
                      <span className="text-slate-600 font-medium">
                        {isGstInvoice ? "Taxable Value" : "Net Subtotal"}
                      </span>
                      <span className="font-mono font-semibold">
                        {formatInvoiceMoney(
                          totals.taxableBase,
                          invoice.currency
                        )}
                      </span>
                    </div>
                  </>
                )}
                {isGstInvoice &&
                  normalizedTaxMode === "CGST_SGST" &&
                  (totals.taxTotal > 0 || Boolean(invoice.gstMetaJson)) && (
                    <>
                      <div className="flex justify-between px-3 py-1.5">
                        <span className="text-slate-600">
                          CGST
                          {uniformGstRate ? ` (${uniformGstRate / 2}%)` : ""}
                        </span>
                        <span className="font-mono">
                          {formatInvoiceMoney(totals.cgst, invoice.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between px-3 py-1.5">
                        <span className="text-slate-600">
                          SGST
                          {uniformGstRate ? ` (${uniformGstRate / 2}%)` : ""}
                        </span>
                        <span className="font-mono">
                          {formatInvoiceMoney(totals.sgst, invoice.currency)}
                        </span>
                      </div>
                    </>
                  )}
                {isGstInvoice &&
                  normalizedTaxMode === "IGST" &&
                  (totals.taxTotal > 0 || Boolean(invoice.gstMetaJson)) && (
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-slate-600">
                        IGST{uniformGstRate ? ` (${uniformGstRate}%)` : ""}
                      </span>
                      <span className="font-mono">
                        {formatInvoiceMoney(totals.igst, invoice.currency)}
                      </span>
                    </div>
                  )}
                {isGstInvoice &&
                  normalizedTaxMode === "FLAT" &&
                  totals.taxTotal > 0 && (
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-slate-600">Tax</span>
                      <span className="font-mono">
                        {formatInvoiceMoney(totals.taxTotal, invoice.currency)}
                      </span>
                    </div>
                  )}
                {totals.shippingAmount > 0 && (
                  <div className="flex justify-between px-3 py-1.5">
                    <span className="text-slate-600">Shipping / Other</span>
                    <span className="font-mono">
                      {formatInvoiceMoney(
                        totals.shippingAmount,
                        invoice.currency
                      )}
                    </span>
                  </div>
                )}
                {totals.tdsAmount > 0 && (
                  <div className="flex justify-between px-3 py-1.5 text-rose-700">
                    <span>Less: TDS ({invoice.tdsPercent}%)</span>
                    <span className="font-mono">
                      -{formatInvoiceMoney(totals.tdsAmount, invoice.currency)}
                    </span>
                  </div>
                )}
                {(totals.roundOff !== 0 || Boolean(gstMeta.enableRoundOff)) && (
                  <div className="flex justify-between px-3 py-1.5">
                    <span className="text-slate-600">Round-Off</span>
                    <span className="font-mono">
                      {totals.roundOff > 0
                        ? `+${formatInvoiceMoney(
                            totals.roundOff,
                            invoice.currency
                          )}`
                        : totals.roundOff < 0
                        ? `-${formatInvoiceMoney(
                            Math.abs(totals.roundOff),
                            invoice.currency
                          )}`
                        : formatInvoiceMoney(0, invoice.currency)}
                    </span>
                  </div>
                )}
                <div
                  style={{
                    backgroundColor: style.primaryColor,
                    color: "#ffffff",
                  }}
                  className="flex justify-between px-3 py-2 font-extrabold text-[12.5px]"
                >
                  <span>Grand Total</span>
                  <span className="font-mono">
                    {formatInvoiceMoney(totals.grandTotal, invoice.currency)}
                  </span>
                </div>
                {totals.amountPaid > 0 && (
                  <>
                    <div className="flex justify-between px-3 py-1.5 text-emerald-700 font-semibold">
                      <span>Amount Paid</span>
                      <span className="font-mono">
                        {formatInvoiceMoney(
                          totals.amountPaid,
                          invoice.currency
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 font-extrabold text-slate-900 bg-slate-50">
                      <span>Balance Due</span>
                      <span className="font-mono">
                        {formatInvoiceMoney(
                          totals.balanceDue,
                          invoice.currency
                        )}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Compact HSN/SAC Tax Summary Table */}
          {showHsnSummary && (
            <div
              className={`rounded-lg overflow-hidden ${
                isBoxedGrid || isBoldBorder
                  ? "border border-slate-500"
                  : "border border-slate-200"
              }`}
            >
              <div
                style={{
                  backgroundColor: `${style.primaryColor}10`,
                  color: style.primaryColor,
                }}
                className="px-2.5 py-1 text-[9.5px] font-extrabold uppercase tracking-wider border-b border-slate-200"
              >
                HSN / SAC Tax Summary
              </div>
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-1 px-2 text-left font-bold">HSN/SAC</th>
                    <th className="py-1 px-2 text-right font-bold">Tax %</th>
                    <th className="py-1 px-2 text-right font-bold">
                      Taxable Value
                    </th>
                    {normalizedTaxMode === "CGST_SGST" ? (
                      <>
                        <th className="py-1 px-2 text-right font-bold">CGST</th>
                        <th className="py-1 px-2 text-right font-bold">SGST</th>
                      </>
                    ) : (
                      <th className="py-1 px-2 text-right font-bold">IGST</th>
                    )}
                    <th className="py-1 px-2 text-right font-bold">
                      Total Tax
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {totals.hsnSummary.map((h) => (
                    <tr
                      key={`${h.hsnSac}-${h.taxRate}`}
                      className={
                        isBoxedGrid
                          ? "[&>td]:border-r [&>td]:border-slate-200 last:[&>td]:border-r-0"
                          : ""
                      }
                    >
                      <td className="py-1 px-2 font-mono font-semibold text-slate-800">
                        {h.hsnSac === "N/A" ? "—" : h.hsnSac}
                      </td>
                      <td className="py-1 px-2 text-right text-slate-600">
                        {h.taxRate}%
                      </td>
                      <td className="py-1 px-2 text-right font-mono">
                        {formatInvoiceMoney(h.taxableAmount, invoice.currency)}
                      </td>
                      {normalizedTaxMode === "CGST_SGST" ? (
                        <>
                          <td className="py-1 px-2 text-right font-mono">
                            {formatInvoiceMoney(h.cgst, invoice.currency)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono">
                            {formatInvoiceMoney(h.sgst, invoice.currency)}
                          </td>
                        </>
                      ) : (
                        <td className="py-1 px-2 text-right font-mono">
                          {formatInvoiceMoney(h.igst, invoice.currency)}
                        </td>
                      )}
                      <td className="py-1 px-2 text-right font-mono font-bold text-slate-900">
                        {formatInvoiceMoney(h.totalTax, invoice.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                    <td className="py-1 px-2" colSpan={2}>
                      Total
                    </td>
                    <td className="py-1 px-2 text-right font-mono">
                      {formatInvoiceMoney(
                        hsnTotals.taxableAmount,
                        invoice.currency
                      )}
                    </td>
                    {normalizedTaxMode === "CGST_SGST" ? (
                      <>
                        <td className="py-1 px-2 text-right font-mono">
                          {formatInvoiceMoney(hsnTotals.cgst, invoice.currency)}
                        </td>
                        <td className="py-1 px-2 text-right font-mono">
                          {formatInvoiceMoney(hsnTotals.sgst, invoice.currency)}
                        </td>
                      </>
                    ) : (
                      <td className="py-1 px-2 text-right font-mono">
                        {formatInvoiceMoney(hsnTotals.igst, invoice.currency)}
                      </td>
                    )}
                    <td className="py-1 px-2 text-right font-mono">
                      {formatInvoiceMoney(hsnTotals.totalTax, invoice.currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Footer: Notes, Terms & Authorized Signatory */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-12 gap-5 items-end">
          <div className="col-span-7 space-y-2 text-[10.5px] text-slate-600">
            {style.showNotes && invoice.notes && (
              <div>
                <div className="font-bold uppercase text-[9.5px] text-slate-500">
                  Notes
                </div>
                <div className="whitespace-pre-line">{invoice.notes}</div>
              </div>
            )}
            {style.showTerms && invoice.terms && (
              <div>
                <div className="font-bold uppercase text-[9.5px] text-slate-500">
                  Terms &amp; Conditions
                </div>
                <div className="whitespace-pre-line leading-snug">
                  {invoice.terms}
                </div>
              </div>
            )}
          </div>

          {style.showSignatory && (
            <div className="col-span-5 text-right flex flex-col items-end">
              {style.showForCompanyLine !== false && (
                <div className="text-[10.5px] font-bold text-slate-800">
                  For {invoice.billerCompany || invoice.billerName}
                </div>
              )}
              <div
                className="relative my-1"
                style={{
                  height: `${signSpacePx}px`,
                  width: "240px",
                  maxWidth: "100%",
                }}
              >
                {style.showSignatureImage && invoice.signatureUrl && (
                  <div
                    className="absolute pointer-events-none select-none"
                    style={{
                      left: `${sigPl.x}px`,
                      top: `${sigPl.y}px`,
                      width: `${sigPl.w}px`,
                      height: `${sigPl.h}px`,
                      transform: sigPl.rotation
                        ? `rotate(${sigPl.rotation}deg)`
                        : undefined,
                      transformOrigin: "center center",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={invoice.signatureUrl}
                      alt="Signature"
                      draggable={false}
                      className="block h-full w-full pointer-events-none select-none"
                      style={{
                        objectFit: sigPl.keepAspect ? "contain" : "fill",
                      }}
                    />
                  </div>
                )}
                {style.showStampImage && invoice.stampUrl && (
                  <div
                    className="absolute pointer-events-none select-none"
                    style={{
                      left: `${stampPl.x}px`,
                      top: `${stampPl.y}px`,
                      width: `${stampPl.w}px`,
                      height: `${stampPl.h}px`,
                      transform: stampPl.rotation
                        ? `rotate(${stampPl.rotation}deg)`
                        : undefined,
                      transformOrigin: "center center",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={invoice.stampUrl}
                      alt="Official Seal"
                      draggable={false}
                      className="block h-full w-full pointer-events-none select-none"
                      style={{
                        objectFit: stampPl.keepAspect ? "contain" : "fill",
                        opacity: 0.92,
                      }}
                    />
                  </div>
                )}
              </div>
              {(style.showSignatoryName !== false ||
                (style.showSignatoryDesignation !== false &&
                  Boolean(invoice.signatoryDesignation))) && (
                <div className="border-t border-slate-300 pt-1 min-w-[160px]">
                  {style.showSignatoryName !== false && (
                    <div className="text-[11px] font-bold text-slate-900">
                      {invoice.signatoryName || "Authorized Signatory"}
                    </div>
                  )}
                  {style.showSignatoryDesignation !== false &&
                    invoice.signatoryDesignation && (
                      <div className="text-[10px] text-slate-500">
                        {invoice.signatoryDesignation}
                      </div>
                    )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Cleanly prints a rendered InvoiceSheetPreview element on A4 portrait
 * through an isolated hidden iframe so workspace sidebar/chrome never leak
 * into the printout.
 */
export function printWorkspaceInvoiceSheet(
  element: HTMLElement | null,
  title?: string
): void {
  if (typeof window === "undefined") return;
  if (!element) {
    window.print();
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
    .map((node) => node.outerHTML)
    .join("\n");

  const safeTitle = (title || "Invoice")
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
    min-height: 297mm !important;
    height: auto !important;
    margin: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    box-sizing: border-box !important;
  }
</style>
</head>
<body>
  <div class="a4-print-root">${element.outerHTML}</div>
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
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };

  iframe.onload = () => {
    const imgs = Array.from(frameDoc.images || []);
    if (imgs.length === 0) {
      window.setTimeout(triggerPrint, 150);
      return;
    }
    Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.onload = () => res();
              img.onerror = () => res();
            })
      )
    ).then(() => window.setTimeout(triggerPrint, 120));
  };

  window.setTimeout(triggerPrint, 1000);
}

/**
 * Guarantees PDF-only download for any WorkspaceInvoice:
 * - Uploaded PDF or Image invoices go through downloadVaultDocumentAsPdf() (images converted to A4 PDF).
 * - Builder invoices render to A4 PDF via renderLetterheadElementToPdf() (mounting offscreen if needed).
 */
export async function downloadWorkspaceInvoiceAsPdf(
  invoice: InvoiceRecordData,
  mountedSheetEl?: HTMLElement | null
): Promise<void> {
  if (invoice.sourceMode === "UPLOAD" && invoice.uploadedFileDataUrl) {
    await downloadVaultDocumentAsPdf({
      title: invoice.invoiceNumber || "Invoice",
      fileName: ensurePdfFileName(
        invoice.uploadedFileName,
        invoice.invoiceNumber || "Invoice"
      ),
      mimeType: invoice.uploadedMimeType || "application/pdf",
      fileDataUrl: invoice.uploadedFileDataUrl,
    });
    return;
  }

  if (mountedSheetEl) {
    const { blob } = await renderLetterheadElementToPdf(mountedSheetEl);
    triggerBlobDownload(
      blob,
      ensurePdfFileName(null, invoice.invoiceNumber || "Invoice")
    );
    return;
  }

  // Mount offscreen InvoiceSheetPreview cleanly so table-row Download PDF works directly
  const host = document.createElement("div");
  Object.assign(host.style, {
    position: "fixed",
    left: "-15000px",
    top: "0px",
    width: "210mm",
    background: "#ffffff",
    zIndex: "-9999",
    pointerEvents: "none",
  });
  document.body.appendChild(host);

  const { createRoot } = await import("react-dom/client");
  const root = createRoot(host);
  try {
    root.render(<InvoiceSheetPreview invoice={invoice} />);
    await new Promise<void>((r) => window.setTimeout(r, 220));
    const imgs = Array.from(host.querySelectorAll("img"));
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.onload = () => res();
              img.onerror = () => res();
            })
      )
    );
    const sheetEl =
      host.querySelector<HTMLElement>(".letterhead-print-sheet") || host;
    const { blob } = await renderLetterheadElementToPdf(sheetEl);
    triggerBlobDownload(
      blob,
      ensurePdfFileName(null, invoice.invoiceNumber || "Invoice")
    );
  } finally {
    root.unmount();
    if (host.parentNode) host.parentNode.removeChild(host);
  }
}
