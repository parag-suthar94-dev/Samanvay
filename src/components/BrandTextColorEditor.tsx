"use client";

import React from "react";
import { Bold, Italic, Palette, Plus, Underline, X } from "lucide-react";
import {
  type TextColorConfig,
  type TextColorMode,
  type WordColorStrategy,
} from "@/lib/payslip-config";
import { normalizeHexColor } from "@/lib/portal-theme";

const EXTRA_PALETTE = [
  "#181240",
  "#1CA39E",
  "#2573B8",
  "#3A53B4",
  "#38286E",
  "#1A5E63",
  "#ffffff",
  "#e11d48",
  "#d97706",
];

const SAMANVAY_BRAND_SWATCHES = [
  { hex: "#181240", name: "Deep Indigo Navy" },
  { hex: "#1CA39E", name: "Vibrant Teal" },
  { hex: "#2573B8", name: "Cerulean Blue" },
  { hex: "#3A53B4", name: "Royal Cobalt" },
  { hex: "#38286E", name: "Violet-Indigo" },
  { hex: "#1A5E63", name: "Slate Teal" },
  { hex: "#FFFFFF", name: "Crisp White" },
];

export function normalizePercentages(
  rawPcts: number[] | undefined,
  count: number
): number[] {
  if (count <= 0) return [];
  if (count === 1) return [100];

  const base: number[] = [];
  for (let i = 0; i < count; i++) {
    const val = rawPcts?.[i];
    base.push(
      val !== undefined && Number.isFinite(val)
        ? Math.max(0, Math.min(100, Math.round(val)))
        : Math.floor(100 / count)
    );
  }
  const sum = base.reduce((a, b) => a + b, 0);
  if (sum <= 0) {
    const eq = Math.floor(100 / count);
    const arr = Array(count).fill(eq);
    arr[count - 1] = 100 - eq * (count - 1);
    return arr;
  }
  if (sum !== 100) {
    const scaled = base.map((v) => Math.round((v / sum) * 100));
    const diff = 100 - scaled.reduce((a, b) => a + b, 0);
    scaled[count - 1] = Math.max(0, scaled[count - 1] + diff);
    return scaled;
  }
  return base;
}

export function computeTextColorSegments(
  text: string,
  config?: TextColorConfig | null
): { text: string; color: string }[] | null {
  if (!text || !config || config.mode === "DEFAULT") {
    return null;
  }

  const palette =
    config.colors && config.colors.length > 0
      ? config.colors
      : ["#0f172a", "#4f46e5"];

  if (config.mode === "SINGLE") {
    return [{ text, color: palette[0] || "#0f172a" }];
  }

  if (config.mode === "BY_WORD") {
    const tokens = text.split(/(\s+)/);
    const segments: { text: string; color: string }[] = [];
    let wordIndex = 0;
    let lastWordColor = palette[0] || "#0f172a";

    // Build cumulative thresholds for SPLIT strategy
    const counts = config.wordCounts || [];
    const thresholds: number[] = [];
    let acc = 0;
    for (let i = 0; i < palette.length - 1; i++) {
      acc += Math.max(1, Math.round(Number(counts[i] ?? 1)));
      thresholds.push(acc);
    }

    for (const tok of tokens) {
      if (!tok) continue;
      if (/^\s+$/.test(tok)) {
        segments.push({ text: tok, color: lastWordColor });
        continue;
      }

      let colorIdx = 0;
      if (config.wordStrategy === "ALTERNATE") {
        colorIdx = wordIndex % palette.length;
      } else if (config.wordStrategy === "CUSTOM_WORDS") {
        const assigned = config.customWordColorIndices?.[wordIndex];
        colorIdx =
          assigned !== undefined
            ? Math.abs(Math.round(assigned)) % palette.length
            : wordIndex % palette.length;
      } else {
        // SPLIT by word counts
        colorIdx = palette.length - 1;
        for (let c = 0; c < thresholds.length; c++) {
          if (wordIndex < thresholds[c]) {
            colorIdx = c;
            break;
          }
        }
      }

      const chosen = palette[colorIdx] || palette[0] || "#0f172a";
      lastWordColor = chosen;
      segments.push({ text: tok, color: chosen });
      wordIndex++;
    }

    // Merge adjacent segments of identical color
    const merged: { text: string; color: string }[] = [];
    for (const seg of segments) {
      const prev = merged[merged.length - 1];
      if (prev && prev.color === seg.color) {
        prev.text += seg.text;
      } else {
        merged.push({ ...seg });
      }
    }
    return merged;
  }

  if (config.mode === "BY_LENGTH") {
    const chars = Array.from(text);
    const total = chars.length;
    if (total === 0) return null;

    const pcts = normalizePercentages(
      config.lengthPercentages,
      palette.length
    );
    const segments: { text: string; color: string }[] = [];
    let cumPct = 0;
    let prevIdx = 0;

    for (let i = 0; i < palette.length; i++) {
      cumPct += pcts[i] ?? 0;
      const endIdx =
        i === palette.length - 1
          ? total
          : Math.min(total, Math.max(prevIdx, Math.round((cumPct / 100) * total)));
      if (endIdx > prevIdx) {
        segments.push({
          text: chars.slice(prevIdx, endIdx).join(""),
          color: palette[i] || palette[0] || "#0f172a",
        });
        prevIdx = endIdx;
      }
    }
    if (prevIdx < total) {
      segments.push({
        text: chars.slice(prevIdx).join(""),
        color: palette[palette.length - 1] || "#0f172a",
      });
    }
    return segments;
  }

  return null;
}

export function StyledBrandText({
  text,
  config,
  className,
}: {
  text: string;
  config?: TextColorConfig | null;
  className?: string;
}) {
  if (!text) return null;

  if (!config) {
    return <span className={className}>{text}</span>;
  }

  const typoStyle: React.CSSProperties = {
    ...(typeof config.bold === "boolean"
      ? { fontWeight: config.bold ? 800 : 400 }
      : {}),
    ...(typeof config.italic === "boolean"
      ? { fontStyle: config.italic ? "italic" : "normal" }
      : {}),
    ...(typeof config.underline === "boolean"
      ? {
          textDecorationLine: config.underline ? "underline" : "none",
          textUnderlineOffset: "3px",
        }
      : {}),
  };

  if (config.mode === "DEFAULT") {
    return (
      <span className={className} style={typoStyle}>
        {text}
      </span>
    );
  }

  if (config.mode === "GRADIENT") {
    const palette =
      config.colors && config.colors.length >= 2
        ? config.colors
        : [config.colors?.[0] || "#0f172a", "#4f46e5"];
    const angle = Number.isFinite(config.gradientAngle)
      ? config.gradientAngle
      : 90;
    return (
      <span
        className={className}
        style={{
          ...typoStyle,
          ...(config.underline
            ? { textDecorationColor: palette[0] || "#2573B8" }
            : {}),
          backgroundImage: `linear-gradient(${angle}deg, ${palette.join(", ")})`,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
        }}
      >
        {text}
      </span>
    );
  }

  const segments = computeTextColorSegments(text, config);
  if (!segments) {
    return (
      <span className={className} style={typoStyle}>
        {text}
      </span>
    );
  }

  const outerTypo: React.CSSProperties = {
    ...(typeof config.bold === "boolean"
      ? { fontWeight: config.bold ? 800 : 400 }
      : {}),
    ...(typeof config.italic === "boolean"
      ? { fontStyle: config.italic ? "italic" : "normal" }
      : {}),
  };

  return (
    <span className={className} style={outerTypo}>
      {segments.map((seg, idx) => (
        <span
          key={idx}
          style={{
            color: seg.color,
            ...(typeof config.underline === "boolean"
              ? {
                  textDecorationLine: config.underline ? "underline" : "none",
                  textDecorationColor: seg.color,
                  textUnderlineOffset: "3px",
                }
              : {}),
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
        >
          {seg.text}
        </span>
      ))}
    </span>
  );
}

export default function BrandTextColorEditor({
  label,
  sampleText,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  sampleText: string;
  value: TextColorConfig;
  onChange: (next: TextColorConfig) => void;
  disabled?: boolean;
}) {
  const [activeSwatchStop, setActiveSwatchStop] = React.useState(0);
  const previewStr = sampleText.trim() || "One Two This Is Name";
  const words = previewStr.split(/\s+/).filter(Boolean);
  const colors =
    value.colors && value.colors.length > 0
      ? value.colors
      : ["#181240", "#1CA39E"];
  const pcts = normalizePercentages(value.lengthPercentages, colors.length);
  const targetStopIdx =
    value.mode === "SINGLE"
      ? 0
      : Math.min(activeSwatchStop, Math.max(0, colors.length - 1));
  const hasLightColorInPalette = colors.some(
    (c) => /^#f[0-9a-f]{5}$|^#e[89a-f][0-9a-f]{4}$|^#ffffff$/i.test(c.trim())
  );

  function handleModeSelect(mode: TextColorMode) {
    if (mode === "SINGLE") {
      onChange({
        ...value,
        mode,
        colors: [colors[0] || "#0f172a"],
      });
      return;
    }
    if (mode === "BY_WORD" || mode === "BY_LENGTH" || mode === "GRADIENT") {
      const nextColors =
        colors.length >= 2
          ? colors
          : [colors[0] || "#0f172a", EXTRA_PALETTE[1]];
      const nextPcts = normalizePercentages(
        value.lengthPercentages,
        nextColors.length
      );
      const nextWordCounts =
        value.wordCounts && value.wordCounts.length >= nextColors.length - 1
          ? value.wordCounts
          : Array.from({ length: Math.max(1, nextColors.length - 1) }, (_, i) =>
              Math.max(1, value.wordCounts?.[i] ?? 1)
            );
      onChange({
        ...value,
        mode,
        colors: nextColors,
        lengthPercentages: nextPcts,
        wordCounts: nextWordCounts,
      });
      return;
    }
    onChange({ ...value, mode });
  }

  function handleColorAt(idx: number, hex: string) {
    const next = [...colors];
    next[idx] = hex;
    onChange({ ...value, colors: next });
  }

  function handleAddColor() {
    if (colors.length >= 6) return;
    const nextHex = EXTRA_PALETTE[colors.length % EXTRA_PALETTE.length];
    const nextColors = [...colors, nextHex];
    const eq = Math.floor(100 / nextColors.length);
    const nextPcts = Array(nextColors.length).fill(eq);
    nextPcts[nextColors.length - 1] = 100 - eq * (nextColors.length - 1);
    const nextWordCounts = Array.from(
      { length: nextColors.length - 1 },
      (_, i) => Math.max(1, value.wordCounts?.[i] ?? 1)
    );
    onChange({
      ...value,
      colors: nextColors,
      lengthPercentages: nextPcts,
      wordCounts: nextWordCounts,
    });
  }

  function handleRemoveColor(idx: number) {
    if (colors.length <= 2) return;
    const nextColors = colors.filter((_, i) => i !== idx);
    const eq = Math.floor(100 / nextColors.length);
    const nextPcts = Array(nextColors.length).fill(eq);
    nextPcts[nextColors.length - 1] = 100 - eq * (nextColors.length - 1);
    const nextWordCounts = Array.from(
      { length: nextColors.length - 1 },
      (_, i) => Math.max(1, value.wordCounts?.[i] ?? 1)
    );
    onChange({
      ...value,
      colors: nextColors,
      lengthPercentages: nextPcts,
      wordCounts: nextWordCounts,
    });
  }

  function handlePercentChange(idx: number, rawVal: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(rawVal || 0)));
    if (colors.length === 2) {
      const nextPcts =
        idx === 0 ? [clamped, 100 - clamped] : [100 - clamped, clamped];
      onChange({ ...value, lengthPercentages: nextPcts });
      return;
    }
    const nextPcts = [...pcts];
    nextPcts[idx] = clamped;
    if (idx < colors.length - 1) {
      const usedBeforeLast = nextPcts
        .slice(0, colors.length - 1)
        .reduce((a, b) => a + b, 0);
      if (usedBeforeLast <= 100) {
        nextPcts[colors.length - 1] = 100 - usedBeforeLast;
      } else {
        // Scale down others if user typed > 100 cumulative
        const excess = usedBeforeLast - 100;
        nextPcts[colors.length - 1] = 0;
        for (let j = colors.length - 2; j >= 0 && excess > 0; j--) {
          if (j !== idx) {
            const cut = Math.min(nextPcts[j], usedBeforeLast - 100);
            nextPcts[j] -= cut;
          }
        }
      }
    } else {
      const rem = 100 - clamped;
      const othersCount = colors.length - 1;
      const each = Math.floor(rem / othersCount);
      for (let j = 0; j < othersCount; j++) {
        nextPcts[j] = j === othersCount - 1 ? rem - each * (othersCount - 1) : each;
      }
    }
    onChange({ ...value, lengthPercentages: nextPcts });
  }

  function handleEqualPercentages() {
    const eq = Math.floor(100 / colors.length);
    const nextPcts = Array(colors.length).fill(eq);
    nextPcts[colors.length - 1] = 100 - eq * (colors.length - 1);
    onChange({ ...value, lengthPercentages: nextPcts });
  }

  function handleWordCountChange(idx: number, countVal: number) {
    const nextCounts = Array.from(
      { length: Math.max(1, colors.length - 1) },
      (_, i) => Math.max(1, value.wordCounts?.[i] ?? 1)
    );
    nextCounts[idx] = Math.max(1, Math.round(countVal || 1));
    onChange({ ...value, wordCounts: nextCounts });
  }

  function cycleWordColor(wordIdx: number) {
    const base = words.map((_, i) =>
      value.customWordColorIndices?.[i] !== undefined
        ? value.customWordColorIndices[i] % colors.length
        : i % colors.length
    );
    base[wordIdx] = ((base[wordIdx] ?? 0) + 1) % colors.length;
    onChange({
      ...value,
      wordStrategy: "CUSTOM_WORDS",
      customWordColorIndices: base,
    });
  }

  return (
    <div className="p-3.5 rounded-2xl border border-slate-200/90 bg-slate-50/70 space-y-3">
      {/* Top Row: Label + Font Style (B / I / U) + Mode Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
          <Palette className="w-3.5 h-3.5 text-indigo-600" />
          <span>{label}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Bold / Italic / Underline Toggles */}
          <div
            className="inline-flex items-center rounded-xl bg-white border border-slate-200 p-0.5 gap-0.5"
            role="group"
            aria-label={`${label} typography styles`}
          >
            <button
              type="button"
              disabled={disabled}
              title="Toggle Bold"
              aria-pressed={value.bold !== false}
              onClick={() =>
                onChange({ ...value, bold: !(value.bold !== false) })
              }
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer disabled:opacity-50 ${
                value.bold !== false
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={disabled}
              title="Toggle Italic"
              aria-pressed={Boolean(value.italic)}
              onClick={() => onChange({ ...value, italic: !value.italic })}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer disabled:opacity-50 ${
                value.italic
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={disabled}
              title="Toggle Underline"
              aria-pressed={Boolean(value.underline)}
              onClick={() =>
                onChange({ ...value, underline: !value.underline })
              }
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer disabled:opacity-50 ${
                value.underline
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap rounded-xl bg-white border border-slate-200 p-0.5 gap-0.5 text-[11px] font-bold">
            {(
              [
                { id: "DEFAULT", label: "Default" },
                { id: "SINGLE", label: "1 Color" },
                { id: "BY_WORD", label: "By Word" },
                { id: "BY_LENGTH", label: "By Length (%)" },
                { id: "GRADIENT", label: "Gradient" },
              ] as { id: TextColorMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => handleModeSelect(m.id)}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer disabled:opacity-50 ${
                  value.mode === m.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SINGLE COLOR CONTROLS */}
      {value.mode === "SINGLE" && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
            <input
              type="color"
              disabled={disabled}
              value={normalizeHexColor(colors[0], "#181240")}
              onChange={(e) => handleColorAt(0, e.target.value)}
              className="w-6 h-6 rounded border-0 cursor-pointer bg-transparent"
            />
            <input
              type="text"
              disabled={disabled}
              value={colors[0] || "#181240"}
              onChange={(e) => handleColorAt(0, e.target.value)}
              onBlur={(e) =>
                handleColorAt(0, normalizeHexColor(e.target.value, "#181240"))
              }
              className="w-20 text-xs font-mono font-bold text-slate-800 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* MULTI-COLOR PALETTE (BY_WORD / BY_LENGTH / GRADIENT) */}
      {(value.mode === "BY_WORD" ||
        value.mode === "BY_LENGTH" ||
        value.mode === "GRADIENT") && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {colors.map((hex, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-2xs"
              >
                <span className="text-[10px] font-bold text-slate-400">
                  #{idx + 1}
                </span>
                <input
                  type="color"
                  disabled={disabled}
                  value={normalizeHexColor(hex, "#181240")}
                  onChange={(e) => handleColorAt(idx, e.target.value)}
                  className="w-6 h-6 rounded border-0 cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  disabled={disabled}
                  value={hex}
                  onChange={(e) => handleColorAt(idx, e.target.value)}
                  onBlur={(e) =>
                    handleColorAt(
                      idx,
                      normalizeHexColor(e.target.value, "#181240")
                    )
                  }
                  className="w-18 text-xs font-mono font-bold text-slate-800 focus:outline-none"
                />
                {value.mode === "BY_LENGTH" && (
                  <div className="flex items-center border-l border-slate-200 pl-1.5 ml-0.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={disabled}
                      value={pcts[idx] ?? 0}
                      onChange={(e) =>
                        handlePercentChange(idx, Number(e.target.value))
                      }
                      className="w-11 text-xs font-bold text-indigo-700 text-right focus:outline-none"
                    />
                    <span className="text-[10px] font-bold text-slate-500 ml-0.5">
                      %
                    </span>
                  </div>
                )}
                {colors.length > 2 && !disabled && (
                  <button
                    type="button"
                    onClick={() => handleRemoveColor(idx)}
                    title="Remove color"
                    className="p-0.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}

            {colors.length < 6 && !disabled && (
              <button
                type="button"
                onClick={handleAddColor}
                className="px-2.5 py-1.5 rounded-xl border border-dashed border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Color</span>
              </button>
            )}
          </div>

          {/* BY_WORD SPECIFIC OPTIONS */}
          {value.mode === "BY_WORD" && (
            <div className="space-y-2.5 bg-white/80 rounded-xl border border-slate-200/80 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Word Coloring Method:
                </span>
                <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
                  {(
                    [
                      { id: "SPLIT", label: "Split by Word Count" },
                      { id: "ALTERNATE", label: "Alternate Words" },
                      { id: "CUSTOM_WORDS", label: "Click Each Word" },
                    ] as { id: WordColorStrategy; label: string }[]
                  ).map((ws) => (
                    <button
                      key={ws.id}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onChange({ ...value, wordStrategy: ws.id })
                      }
                      className={`px-2 py-1 rounded-md transition cursor-pointer ${
                        value.wordStrategy === ws.id
                          ? "bg-indigo-600 text-white"
                          : "text-slate-600 hover:bg-white"
                      }`}
                    >
                      {ws.label}
                    </button>
                  ))}
                </div>
              </div>

              {value.wordStrategy === "SPLIT" && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {colors.slice(0, colors.length - 1).map((hex, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="text-[11px] font-semibold text-slate-700">
                        Color #{idx + 1} Words:
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, words.length)}
                        disabled={disabled}
                        value={Math.max(1, value.wordCounts?.[idx] ?? 1)}
                        onChange={(e) =>
                          handleWordCountChange(idx, Number(e.target.value))
                        }
                        className="w-12 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-xs font-bold text-center"
                      />
                    </div>
                  ))}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: colors[colors.length - 1],
                      }}
                    />
                    <span>Color #{colors.length}: Remaining words</span>
                  </div>
                </div>
              )}

              {value.wordStrategy === "CUSTOM_WORDS" && (
                <div className="space-y-1">
                  <div className="text-[10px] text-slate-500">
                    Click any word below to cycle its font color:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {words.map((w, wIdx) => {
                      const cIdx =
                        value.customWordColorIndices?.[wIdx] !== undefined
                          ? value.customWordColorIndices[wIdx] % colors.length
                          : wIdx % colors.length;
                      const cHex = colors[cIdx] || colors[0];
                      return (
                        <button
                          key={`${w}-${wIdx}`}
                          type="button"
                          disabled={disabled}
                          onClick={() => cycleWordColor(wIdx)}
                          style={{ borderColor: cHex, color: cHex }}
                          className="px-2.5 py-1 rounded-lg border-2 bg-white text-xs font-bold cursor-pointer hover:opacity-80"
                        >
                          {w}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* BY_LENGTH (%) SPECIFIC CONTROLS */}
          {value.mode === "BY_LENGTH" && (
            <div className="space-y-2 bg-white/80 rounded-xl border border-slate-200/80 p-3">
              {colors.length === 2 ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Split Point ({pcts[0]}% / {pcts[1]}%):
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    disabled={disabled}
                    value={pcts[0] ?? 50}
                    onChange={(e) =>
                      handlePercentChange(0, Number(e.target.value))
                    }
                    className="flex-1 min-w-[140px] accent-indigo-600"
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>
                    Adjust each color&apos;s length % above (total = 100%)
                  </span>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={handleEqualPercentages}
                      className="text-indigo-600 font-bold hover:underline cursor-pointer"
                    >
                      Distribute Equal %
                    </button>
                  )}
                </div>
              )}

              {/* Visual proportional % color bar */}
              <div className="h-2.5 w-full rounded-full overflow-hidden flex border border-black/10">
                {colors.map((hex, i) => (
                  <div
                    key={i}
                    style={{
                      width: `${pcts[i] ?? 0}%`,
                      backgroundColor: hex,
                    }}
                    title={`Color #${i + 1}: ${pcts[i] ?? 0}%`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* GRADIENT SPECIFIC CONTROLS */}
          {value.mode === "GRADIENT" && (
            <div className="flex items-center gap-3 text-xs">
              <span className="text-[11px] font-semibold text-slate-600">
                Direction:
              </span>
              <select
                disabled={disabled}
                value={value.gradientAngle ?? 90}
                onChange={(e) =>
                  onChange({ ...value, gradientAngle: Number(e.target.value) })
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
              >
                <option value={90}>Horizontal (Left → Right)</option>
                <option value={135}>Diagonal (135°)</option>
                <option value={180}>Vertical (Top → Bottom)</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* Quick Samanvay Brand Color Swatches */}
      {value.mode !== "DEFAULT" && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">
            Brand Swatches
            {value.mode !== "SINGLE" ? ` (Stop #${targetStopIdx + 1})` : ""}:
          </span>
          {value.mode !== "SINGLE" && colors.length > 1 && (
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 mr-1">
              {colors.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled}
                  onClick={() => setActiveSwatchStop(idx)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                    targetStopIdx === idx
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          )}
          {SAMANVAY_BRAND_SWATCHES.map((sw) => (
            <button
              key={sw.hex}
              type="button"
              disabled={disabled}
              title={`${sw.name} (${sw.hex})`}
              onClick={() => handleColorAt(targetStopIdx, sw.hex)}
              style={{ backgroundColor: sw.hex }}
              className="w-5 h-5 rounded-md border border-slate-300 shadow-2xs hover:scale-110 transition cursor-pointer"
            />
          ))}
        </div>
      )}

      {/* Live Preview Strip (Always shown so Bold / Italic / Underline updates live in every mode) */}
      <div
        className={`px-3.5 py-2 rounded-xl border flex items-center justify-between gap-3 ${
          value.mode !== "DEFAULT" && hasLightColorInPalette
            ? "bg-[#0F1035] border-[#181240]"
            : "bg-white border-slate-200/90"
        }`}
      >
        <span
          className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${
            value.mode !== "DEFAULT" && hasLightColorInPalette
              ? "text-slate-300"
              : "text-slate-400"
          }`}
        >
          Live Preview
        </span>
        <div className="text-sm text-slate-900 truncate">
          <StyledBrandText text={previewStr} config={value} />
        </div>
      </div>
    </div>
  );
}
