"use client";

import React from "react";
import {
  DEFAULT_DIVIDER_COLOR_CONFIG,
  getDividerSpec,
  type DividerColorConfig,
  type DividerStyle,
  type LetterheadConfig,
} from "@/lib/document-studio";

interface Props {
  title: string;
  enabled: boolean;
  onEnabledChange: (next: boolean) => void;
  style: DividerStyle;
  onStyleChange: (next: DividerStyle) => void;
  value: DividerColorConfig | undefined;
  onChange: (next: DividerColorConfig) => void;
  lh: Pick<LetterheadConfig, "primaryColor" | "secondaryColor">;
  disabled?: boolean;
}

const STYLE_OPTIONS: Array<{ id: DividerStyle; label: string; hint: string }> = [
  { id: "SOLID", label: "Solid Line", hint: "1 color" },
  { id: "DOUBLE", label: "Double Legal Line", hint: "1 color" },
  { id: "ACCENT_BAR", label: "Dual-Tone Accent Bar", hint: "2 colors" },
  { id: "GRADIENT", label: "Gradient Line", hint: "2–3 colors" },
];

function ColorField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-9 rounded-md border border-slate-200 cursor-pointer shrink-0"
        />
        <input
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 rounded-md border border-slate-200 px-1.5 py-1 text-[10px] font-mono"
        />
      </div>
    </div>
  );
}

export default function DividerStyleEditor({
  title,
  enabled,
  onEnabledChange,
  style,
  onStyleChange,
  value,
  onChange,
  lh,
  disabled = false,
}: Props) {
  const cfg: DividerColorConfig = { ...DEFAULT_DIVIDER_COLOR_CONFIG, ...(value || {}) };
  const set = (patch: Partial<DividerColorConfig>) => onChange({ ...cfg, ...patch });
  const spec = getDividerSpec(style, cfg, lh);

  const switchToCustom = () =>
    set({
      followTheme: false,
      color1: cfg.followTheme ? lh.primaryColor : cfg.color1,
      color2: cfg.followTheme ? lh.secondaryColor : cfg.color2,
    });

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            disabled={disabled}
            checked={enabled}
            onChange={(e) => onEnabledChange(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600"
          />
          <span>{title}</span>
        </label>
        {enabled && (
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 cursor-pointer">
            <input
              type="checkbox"
              disabled={disabled}
              checked={cfg.followTheme}
              onChange={(e) =>
                e.target.checked ? set({ followTheme: true }) : switchToCustom()
              }
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Use Theme Colors</span>
          </label>
        )}
      </div>

      {enabled && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => onStyleChange(opt.id)}
                className={`px-2 py-1.5 rounded-lg text-left border transition cursor-pointer ${
                  style === opt.id
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                }`}
              >
                <div className="text-[10px] font-semibold leading-tight">
                  {opt.label}
                </div>
                <div
                  className={`text-[9px] ${
                    style === opt.id ? "text-indigo-100" : "text-slate-400"
                  }`}
                >
                  {opt.hint}
                </div>
              </button>
            ))}
          </div>

          {/* Live line preview */}
          <div className="bg-white rounded-lg border border-slate-200 px-3 py-2.5">
            {spec.kind === "SPLIT" ? (
              <div
                className="flex w-full rounded-full overflow-hidden"
                style={{ height: spec.height }}
              >
                <div style={{ width: `${spec.splitPercent}%`, background: spec.color1 }} />
                <div
                  style={{ width: `${100 - spec.splitPercent}%`, background: spec.color2 }}
                />
              </div>
            ) : spec.kind === "GRADIENT" ? (
              <div
                className="w-full rounded-full"
                style={{ height: spec.height, backgroundImage: spec.backgroundImage }}
              />
            ) : (
              <div className="w-full" style={{ borderTop: spec.borderTop }} />
            )}
          </div>

          {cfg.followTheme ? (
            <p className="text-[10px] text-slate-500">
              Using theme{" "}
              {style === "SOLID" || style === "DOUBLE"
                ? "Primary color"
                : "Primary + Accent colors"}
              . Untick &ldquo;Use Theme Colors&rdquo; to pick custom
              {style === "SOLID" || style === "DOUBLE" ? " color" : " colors"}.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <ColorField
                label={
                  style === "SOLID" || style === "DOUBLE"
                    ? "Line Color"
                    : style === "ACCENT_BAR"
                    ? "Left / Main Color"
                    : "Start Color"
                }
                value={cfg.color1}
                onChange={(v) => set({ color1: v })}
                disabled={disabled}
              />
              {(style === "ACCENT_BAR" || style === "GRADIENT") && (
                <ColorField
                  label={style === "ACCENT_BAR" ? "Right / Accent Color" : "Middle / End Color"}
                  value={cfg.color2}
                  onChange={(v) => set({ color2: v })}
                  disabled={disabled}
                />
              )}
              {style === "GRADIENT" && cfg.useThirdStop && (
                <ColorField
                  label="Third Color"
                  value={cfg.color3}
                  onChange={(v) => set({ color3: v })}
                  disabled={disabled}
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                Thickness ({cfg.thicknessPx ? `${cfg.thicknessPx}px` : "Auto"})
              </label>
              <input
                type="range"
                min={0}
                max={10}
                disabled={disabled}
                value={cfg.thicknessPx}
                onChange={(e) => set({ thicknessPx: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            {style === "ACCENT_BAR" && (
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Color Split ({cfg.splitPercent}% / {100 - cfg.splitPercent}%)
                </label>
                <input
                  type="range"
                  min={10}
                  max={90}
                  disabled={disabled}
                  value={cfg.splitPercent}
                  onChange={(e) => set({ splitPercent: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            )}

            {style === "GRADIENT" && (
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                  Direction ({cfg.gradientAngle}°)
                </label>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={15}
                  disabled={disabled}
                  value={cfg.gradientAngle}
                  onChange={(e) => set({ gradientAngle: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            )}
          </div>

          {style === "GRADIENT" && (
            <div className="flex flex-wrap gap-4 text-[11px] text-slate-700">
              {!cfg.followTheme && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={cfg.useThirdStop}
                    onChange={(e) => set({ useThirdStop: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Add 3rd Color</span>
                </label>
              )}
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={cfg.fadeOut}
                  onChange={(e) => set({ fadeOut: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Fade Out at End</span>
              </label>
            </div>
          )}
        </>
      )}
    </div>
  );
}
