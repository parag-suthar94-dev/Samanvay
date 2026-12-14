"use client";

import React from "react";
import {
  Palette,
  Layout,
  PanelTop,
  Table2,
  PanelBottom,
} from "lucide-react";
import InfoTooltip from "@/components/InfoTooltip";
import {
  THEME_PRESETS,
  type InvoiceStyleConfig,
  type InvoiceThemePreset,
} from "@/lib/invoice-studio";

interface InvoiceStyleCustomizerProps {
  style: InvoiceStyleConfig;
  onChange: (next: InvoiceStyleConfig) => void;
}

const FONT_OPTIONS = [
  {
    label: "Modern Sans (Inter / System)",
    value: "Inter, ui-sans-serif, system-ui, sans-serif",
  },
  { label: "Editorial Serif (Georgia)", value: "Georgia, Cambria, serif" },
  {
    label: "Geometric Clean (Verdana)",
    value: "Verdana, Geneva, Tahoma, sans-serif",
  },
  {
    label: "Ledger Mono (Courier New)",
    value: "'Courier New', Courier, monospace",
  },
];

const HEADER_VISIBILITY_TOGGLES: Array<{
  key: keyof InvoiceStyleConfig;
  label: string;
}> = [
  { key: "showLogo", label: "Show Logo" },
  { key: "showTagline", label: "Tagline" },
  { key: "showGstin", label: "GST" },
  { key: "showQrCode", label: "GST / e-Invoice QR Section" },
  { key: "showCin", label: "CIN" },
  { key: "showPan", label: "PAN" },
  { key: "showClientLogo", label: "Client Logo" },
  { key: "showPlaceOfSupply", label: "Place of Supply" },
  { key: "showPoNumber", label: "PO Number" },
  { key: "showSubject", label: "Subject" },
];

const BODY_VISIBILITY_TOGGLES: Array<{
  key: keyof InvoiceStyleConfig;
  label: string;
}> = [
  { key: "showHsnSac", label: "HSN/SAC Column" },
  { key: "showDiscountCol", label: "Discount Column" },
  { key: "showTaxCol", label: "Tax Column" },
  { key: "zebraRows", label: "Zebra Rows" },
];

const FOOTER_VISIBILITY_TOGGLES: Array<{
  key: keyof InvoiceStyleConfig;
  label: string;
}> = [
  { key: "showAmountInWords", label: "Amount in Words" },
  { key: "showBankDetails", label: "Bank & NEFT Block" },
  { key: "showUpiQrHint", label: "UPI Payment QR" },
  { key: "showTerms", label: "Terms" },
  { key: "showNotes", label: "Notes" },
  { key: "showSignatory", label: "Signatory Block" },
  { key: "showSignatureImage", label: "Signature Image" },
  { key: "showStampImage", label: "Stamp Image" },
];

export default function InvoiceStyleCustomizer({
  style,
  onChange,
}: InvoiceStyleCustomizerProps) {
  function applyPreset(presetId: InvoiceThemePreset) {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({
      ...style,
      layoutPreset: presetId,
      ...preset.colors,
    });
  }

  function renderToggleGrid(
    items: Array<{ key: keyof InvoiceStyleConfig; label: string }>,
    colsClass = "grid-cols-2 sm:grid-cols-3"
  ) {
    return (
      <div className={`grid ${colsClass} gap-1.5`}>
        {items.map((t) => {
          const checked = Boolean(style[t.key]);
          return (
            <label
              key={t.key}
              className={`flex items-center gap-2 px-2.5 h-9 rounded-lg border text-[11px] font-semibold cursor-pointer transition min-w-0 ${
                checked
                  ? "bg-indigo-50/80 border-indigo-200 text-indigo-900"
                  : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) =>
                  onChange({ ...style, [t.key]: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 shrink-0"
              />
              <span className="truncate whitespace-nowrap">{t.label}</span>
            </label>
          );
        })}
      </div>
    );
  }

  function renderColorPicker(
    key:
      | "primaryColor"
      | "accentColor"
      | "headerBgColor"
      | "headerTextColor"
      | "tableHeaderBg"
      | "tableHeaderTextColor",
    label: string
  ) {
    return (
      <label className="flex items-center justify-between gap-2 px-2.5 h-9 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer min-w-0">
        <span className="truncate whitespace-nowrap">{label}</span>
        <input
          type="color"
          value={String(style[key] || "#1e3a8a")}
          onChange={(e) => onChange({ ...style, [key]: e.target.value })}
          className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
        />
      </label>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. Overall Theme Preset & Brand Palette */}
      <section className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
          <Layout className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>1. Overall Theme Preset &amp; Brand Palette</span>
          <InfoTooltip content="Switch between 6 full A4 structural invoice themes and set your core primary and accent colors." />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-600">
            Layout Theme Preset
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {THEME_PRESETS.map((p) => {
              const active = style.layoutPreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer min-w-0 ${
                    active
                      ? "border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-500/15"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold text-slate-900 leading-tight">
                      {p.label}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full shrink-0 border border-white shadow-xs"
                      style={{
                        backgroundColor: p.colors.primaryColor || "#1e3a8a",
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-2 leading-tight">
                    {p.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Palette className="w-3 h-3 text-indigo-600 shrink-0" />
            <span>Brand Palette</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {renderColorPicker("primaryColor", "Primary Color")}
            {renderColorPicker("accentColor", "Accent Highlight")}
          </div>
        </div>
      </section>

      {/* 2. Header (Top of Invoice) */}
      <section className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
          <PanelTop className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>2. Header (Top of Invoice)</span>
          <InfoTooltip content="Configure the top masthead title, logo alignment & width, header colors, and visible biller/client header metadata." />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Document Heading Text
            </label>
            <input
              type="text"
              value={style.documentHeading}
              onChange={(e) =>
                onChange({ ...style, documentHeading: e.target.value })
              }
              placeholder="TAX INVOICE"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Logo Position
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 h-9 rounded-xl bg-slate-200/70 items-center">
              {(["LEFT", "CENTER", "RIGHT"] as const).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => onChange({ ...style, logoPosition: pos })}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap inline-flex items-center justify-center transition ${
                    style.logoPosition === pos
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Logo Width ({style.logoWidthPx}px)
            </label>
            <div className="h-9 flex items-center px-2.5 rounded-xl border border-slate-200 bg-white">
              <input
                type="range"
                min={56}
                max={210}
                value={style.logoWidthPx}
                onChange={(e) =>
                  onChange({ ...style, logoWidthPx: Number(e.target.value) })
                }
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>

          {renderColorPicker("headerBgColor", "Header Background")}
          {renderColorPicker("headerTextColor", "Header Text")}
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-600">
            Header Visibility Toggles
          </label>
          {renderToggleGrid(HEADER_VISIBILITY_TOGGLES, "grid-cols-2 sm:grid-cols-3")}
        </div>
      </section>

      {/* 3. Body & Line Items Table (Middle of Invoice) */}
      <section className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
          <Table2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>3. Body &amp; Line Items Table (Middle of Invoice)</span>
          <InfoTooltip content="Control typography, row density, table borders, table header colors, watermark, and line-item columns." />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Font Family
            </label>
            <select
              value={style.fontFamily}
              onChange={(e) =>
                onChange({ ...style, fontFamily: e.target.value })
              }
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium whitespace-nowrap"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Font Size Scale
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 h-9 rounded-xl bg-slate-200/70 items-center">
              {(["SM", "MD", "LG"] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChange({ ...style, fontScale: sz })}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center transition ${
                    style.fontScale === sz
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Row Density
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 h-9 rounded-xl bg-slate-200/70 items-center">
              {(["COMPACT", "COMFORTABLE", "SPACIOUS"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ ...style, density: d })}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center transition ${
                    style.density === d
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {d === "COMPACT"
                    ? "Tight"
                    : d === "COMFORTABLE"
                    ? "Normal"
                    : "Airy"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Border Style
            </label>
            <select
              value={style.borderStyle}
              onChange={(e) =>
                onChange({
                  ...style,
                  borderStyle: e.target.value as InvoiceStyleConfig["borderStyle"],
                })
              }
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium whitespace-nowrap"
            >
              <option value="SUBTLE">Subtle Rounded</option>
              <option value="GRID">Full Boxed Grid</option>
              <option value="BOLD">Bold Outline</option>
              <option value="MINIMAL">Minimal Clean</option>
            </select>
          </div>

          {renderColorPicker("tableHeaderBg", "Table Header BG")}
          {renderColorPicker("tableHeaderTextColor", "Table Header Text")}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Watermark Text (Optional)
            </label>
            <input
              type="text"
              value={style.watermarkText}
              onChange={(e) =>
                onChange({ ...style, watermarkText: e.target.value })
              }
              placeholder="e.g. PAID / CONFIDENTIAL / DRAFT"
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Watermark Opacity ({Math.round((style.watermarkOpacity ?? 0.06) * 100)}%)
            </label>
            <div className="h-9 flex items-center px-2.5 rounded-xl border border-slate-200 bg-white">
              <input
                type="range"
                min={0.02}
                max={0.3}
                step={0.01}
                value={style.watermarkOpacity ?? 0.06}
                onChange={(e) =>
                  onChange({
                    ...style,
                    watermarkOpacity: Number(e.target.value),
                  })
                }
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-600">
            Body &amp; Table Visibility Toggles
          </label>
          {renderToggleGrid(BODY_VISIBILITY_TOGGLES, "grid-cols-2")}
        </div>
      </section>

      {/* 4. Footer: Totals, Bank, Signatory & Terms (Bottom of Invoice) */}
      <section className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
          <PanelBottom className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>4. Footer: Totals, Bank, Signatory &amp; Terms (Bottom of Invoice)</span>
          <InfoTooltip content="Toggle totals in words, bank & UPI remittance details, notes, terms, and signatory/stamp blocks." />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-600">
            Footer Visibility Toggles
          </label>
          {renderToggleGrid(FOOTER_VISIBILITY_TOGGLES, "grid-cols-2")}
        </div>
      </section>
    </div>
  );
}
