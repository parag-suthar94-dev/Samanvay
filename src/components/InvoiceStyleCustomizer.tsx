"use client";

import React from "react";
import { Palette, Layout, Eye, Type, Sliders } from "lucide-react";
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

const VISIBILITY_TOGGLES: Array<{
  key: keyof InvoiceStyleConfig;
  label: string;
}> = [
  { key: "showLogo", label: "Biller Logo" },
  { key: "showTagline", label: "Company Tagline" },
  { key: "showGstin", label: "GSTIN Number" },
  { key: "showCin", label: "CIN Number" },
  { key: "showPan", label: "PAN Number" },
  { key: "showClientLogo", label: "Recipient Logo" },
  { key: "showPlaceOfSupply", label: "Place of Supply" },
  { key: "showPoNumber", label: "PO / Ref No." },
  { key: "showSubject", label: "Subject Line" },
  { key: "showHsnSac", label: "HSN / SAC Column" },
  { key: "showDiscountCol", label: "Discount Column" },
  { key: "showTaxCol", label: "GST / Tax Column" },
  { key: "zebraRows", label: "Zebra Striped Rows" },
  { key: "showAmountInWords", label: "Amount in Words" },
  { key: "showBankDetails", label: "Bank & NEFT Block" },
  { key: "showUpiQrHint", label: "UPI ID Badge" },
  { key: "showNotes", label: "Notes Block" },
  { key: "showTerms", label: "Terms & Conditions" },
  { key: "showSignatory", label: "Signatory Block" },
  { key: "showSignatureImage", label: "Signature Image" },
  { key: "showStampImage", label: "Company Seal / Stamp" },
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

  return (
    <div className="space-y-5">
      {/* 1. Theme Presets */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
          <Layout className="w-3.5 h-3.5 text-indigo-600" />
          <span>Layout Theme Preset</span>
          <InfoTooltip content="Switch between 6 full A4 structural invoice themes. Selecting a preset updates colors and borders, which you can further fine-tune below." />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {THEME_PRESETS.map((p) => {
            const active = style.layoutPreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? "border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900">
                    {p.label}
                  </span>
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-white shadow-xs"
                    style={{
                      backgroundColor: p.colors.primaryColor || "#1e3a8a",
                    }}
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-2">
                  {p.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Colors */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
          <Palette className="w-3.5 h-3.5 text-indigo-600" />
          <span>Brand Colors</span>
          <InfoTooltip content="Customize primary, accent, masthead background, and table header colors to match each template or client." />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {[
            { key: "primaryColor" as const, label: "Primary Color" },
            { key: "accentColor" as const, label: "Accent Highlight" },
            { key: "headerBgColor" as const, label: "Header Background" },
            { key: "headerTextColor" as const, label: "Header Text" },
            { key: "tableHeaderBg" as const, label: "Table Header BG" },
            { key: "tableHeaderTextColor" as const, label: "Table Header Text" },
          ].map((c) => (
            <label
              key={c.key}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              <span>{c.label}</span>
              <input
                type="color"
                value={String(style[c.key] || "#1e3a8a")}
                onChange={(e) =>
                  onChange({ ...style, [c.key]: e.target.value })
                }
                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          ))}
        </div>
      </div>

      {/* 3. Typography & Spacing */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
          <Type className="w-3.5 h-3.5 text-indigo-600" />
          <span>Typography, Scale &amp; Borders</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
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
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Font Family
            </label>
            <select
              value={style.fontFamily}
              onChange={(e) =>
                onChange({ ...style, fontFamily: e.target.value })
              }
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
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
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
              {(["SM", "MD", "LG"] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChange({ ...style, fontScale: sz })}
                  className={`py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    style.fontScale === sz
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600"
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
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
              {(["COMPACT", "COMFORTABLE", "SPACIOUS"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ ...style, density: d })}
                  className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                    style.density === d
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600"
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
        </div>
      </div>

      {/* 4. Logo Placement & Watermark */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
          <Sliders className="w-3.5 h-3.5 text-indigo-600" />
          <span>Logo Alignment, Borders &amp; Watermark</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Logo Position
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
              {(["LEFT", "CENTER", "RIGHT"] as const).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => onChange({ ...style, logoPosition: pos })}
                  className={`py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    style.logoPosition === pos
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600"
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Logo Width ({style.logoWidthPx}px)
            </label>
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
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
            >
              <option value="SUBTLE">Subtle Rounded</option>
              <option value="GRID">Full Boxed Grid</option>
              <option value="BOLD">Bold Outline</option>
              <option value="MINIMAL">Minimal Clean</option>
            </select>
          </div>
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
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>
        </div>
      </div>

      {/* 5. Field & Section Visibility Toggles */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
          <Eye className="w-3.5 h-3.5 text-indigo-600" />
          <span>Show / Hide Invoice Sections &amp; Columns</span>
          <InfoTooltip content="Toggle any header field, tax column, GSTIN/CIN/PAN, bank details, UPI ID, or signature/stamp block on or off." />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {VISIBILITY_TOGGLES.map((t) => {
            const checked = Boolean(style[t.key]);
            return (
              <label
                key={t.key}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                  checked
                    ? "bg-indigo-50/70 border-indigo-200 text-indigo-900"
                    : "bg-white border-slate-200 text-slate-500"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    onChange({ ...style, [t.key]: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="truncate">{t.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
