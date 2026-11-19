"use client";

import React from "react";
import { useWorkspaceSession } from "@/components/AppShell";
import {
  calculateInvoiceTotals,
  formatInvoiceMoney,
  invoiceAmountInWords,
  parseBankDetails,
  parseLineItems,
  parseStyleConfig,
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

export default function InvoiceSheetPreview({
  invoice,
  companyTagline,
  companyWebsite,
  sheetRef,
}: InvoiceSheetPreviewProps) {
  const { formatDate } = useWorkspaceSession();
  const style = parseStyleConfig(invoice.styleConfigJson);
  const items = parseLineItems(invoice.lineItemsJson);
  const bank = parseBankDetails(invoice.bankDetailsJson);
  const totals = calculateInvoiceTotals({
    items,
    taxMode: invoice.taxMode,
    shippingAmount: invoice.shippingAmount,
    tdsPercent: invoice.tdsPercent,
    amountPaid: invoice.amountPaid,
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
          paddingTop: "24px",
          paddingBottom: "20px",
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
              {invoice.billerCompany &&
                invoice.billerName &&
                invoice.billerCompany !== invoice.billerName && (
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
              <div
                style={{ color: headerSubText }}
                className="text-[10px] flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5"
              >
                {invoice.billerPhone && <span>Ph: {invoice.billerPhone}</span>}
                {invoice.billerEmail && <span>{invoice.billerEmail}</span>}
                {companyWebsite && <span>{companyWebsite}</span>}
              </div>
              <div
                style={{ color: headerText }}
                className="text-[10px] font-semibold flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5"
              >
                {style.showGstin && invoice.billerGstin && (
                  <span>GSTIN: {invoice.billerGstin}</span>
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

          {/* Invoice Badge & Key Metadata */}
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
              style={{
                color: isDarkHeader ? "#ffffff" : style.primaryColor,
              }}
              className="text-[22px] font-black tracking-wider uppercase leading-none"
            >
              {style.documentHeading || "TAX INVOICE"}
            </div>
            <div
              style={{
                backgroundColor: isDarkHeader
                  ? "rgba(255,255,255,0.12)"
                  : "#ffffff",
                borderColor: style.primaryColor,
              }}
              className="mt-2.5 inline-block rounded-lg border px-3 py-2 text-left space-y-1 min-w-[205px]"
            >
              <div className="flex justify-between gap-4 text-[11px]">
                <span style={{ color: headerSubText }}>Invoice No:</span>
                <span
                  style={{ color: headerText }}
                  className="font-extrabold font-mono"
                >
                  {invoice.invoiceNumber || "DRAFT"}
                </span>
              </div>
              <div className="flex justify-between gap-4 text-[11px]">
                <span style={{ color: headerSubText }}>Issue Date:</span>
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
              {style.showPlaceOfSupply && invoice.placeOfSupply && (
                <div className="flex justify-between gap-4 text-[11px]">
                  <span style={{ color: headerSubText }}>Supply Place:</span>
                  <span style={{ color: headerText }} className="font-bold">
                    {invoice.placeOfSupply}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Body */}
      <div
        style={{
          paddingLeft: isSidebar ? "32px" : "28px",
          paddingRight: "28px",
          paddingTop: "18px",
          paddingBottom: "22px",
        }}
        className="relative z-10 flex-1 flex flex-col justify-between gap-4"
      >
        <div className="space-y-4">
          {/* Bill To + Subject Strip */}
          <div
            className={`grid grid-cols-12 gap-4 rounded-xl p-3.5 ${
              isBoxedGrid
                ? "border border-slate-400"
                : "border border-slate-200 bg-slate-50/70"
            }`}
          >
            <div className="col-span-8 flex items-start gap-3">
              {style.showClientLogo && invoice.recipientLogo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={invoice.recipientLogo}
                  alt="Client Logo"
                  className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-1 shrink-0"
                />
              )}
              <div className="space-y-0.5">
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
                  {invoice.recipientPhone && (
                    <span>Ph: {invoice.recipientPhone}</span>
                  )}
                  {invoice.recipientEmail && (
                    <span>{invoice.recipientEmail}</span>
                  )}
                  {style.showGstin && invoice.recipientGstin && (
                    <span className="font-semibold text-slate-800">
                      GSTIN: {invoice.recipientGstin}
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

            <div className="col-span-4 text-right flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Invoice Total Due
                </div>
                <div
                  style={{ color: style.primaryColor }}
                  className="text-[20px] font-black tracking-tight"
                >
                  {formatInvoiceMoney(totals.balanceDue, invoice.currency)}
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
                  {style.showHsnSac && (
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
                    <th className={`${cellPad} font-bold w-16 text-right`}>
                      Disc %
                    </th>
                  )}
                  {style.showTaxCol && (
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
                    {style.showHsnSac && (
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
                      <td className={`${cellPad} text-right`}>
                        {r.discountPercent > 0 ? `${r.discountPercent}%` : "—"}
                      </td>
                    )}
                    {style.showTaxCol && (
                      <td className={`${cellPad} text-right`}>
                        {invoice.taxMode === "NONE" ? "0%" : `${r.taxPercent}%`}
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
                    Total Invoice Amount (In Words)
                  </div>
                  <div className="text-[11.5px] font-bold text-slate-900 mt-0.5">
                    {invoiceAmountInWords(totals.grandTotal, invoice.currency)}
                  </div>
                </div>
              )}

              {style.showBankDetails &&
                (bank.bankName || bank.accountNo || bank.upiId) && (
                  <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-1">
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
                  <div className="flex justify-between px-3 py-1.5 text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono font-semibold">
                      -{formatInvoiceMoney(totals.discountTotal, invoice.currency)}
                    </span>
                  </div>
                )}
                {invoice.taxMode === "CGST_SGST" && totals.taxTotal > 0 && (
                  <>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-slate-600">CGST</span>
                      <span className="font-mono">
                        {formatInvoiceMoney(totals.cgst, invoice.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-slate-600">SGST</span>
                      <span className="font-mono">
                        {formatInvoiceMoney(totals.sgst, invoice.currency)}
                      </span>
                    </div>
                  </>
                )}
                {invoice.taxMode === "IGST" && totals.taxTotal > 0 && (
                  <div className="flex justify-between px-3 py-1.5">
                    <span className="text-slate-600">IGST</span>
                    <span className="font-mono">
                      {formatInvoiceMoney(totals.igst, invoice.currency)}
                    </span>
                  </div>
                )}
                {invoice.taxMode === "FLAT" && totals.taxTotal > 0 && (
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
                        {formatInvoiceMoney(totals.amountPaid, invoice.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 font-extrabold text-slate-900 bg-slate-50">
                      <span>Balance Due</span>
                      <span className="font-mono">
                        {formatInvoiceMoney(totals.balanceDue, invoice.currency)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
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
              <div className="text-[10.5px] font-bold text-slate-800">
                For {invoice.billerCompany || invoice.billerName}
              </div>
              <div className="h-16 flex items-center justify-end gap-2 my-1">
                {style.showStampImage && invoice.stampUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={invoice.stampUrl}
                    alt="Official Seal"
                    className="h-14 w-auto object-contain"
                  />
                )}
                {style.showSignatureImage && invoice.signatureUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={invoice.signatureUrl}
                    alt="Signature"
                    className="h-14 w-auto object-contain"
                  />
                )}
              </div>
              <div className="border-t border-slate-300 pt-1 min-w-[160px]">
                <div className="text-[11px] font-bold text-slate-900">
                  {invoice.signatoryName || "Authorized Signatory"}
                </div>
                {invoice.signatoryDesignation && (
                  <div className="text-[10px] text-slate-500">
                    {invoice.signatoryDesignation}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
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
