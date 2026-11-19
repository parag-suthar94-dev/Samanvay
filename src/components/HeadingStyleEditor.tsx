"use client";

import React from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  RotateCcw,
} from "lucide-react";
import {
  DEFAULT_HEADING_STYLE,
  getHeadingRender,
  normalizeHeadingStyle,
  type HeadingAlign,
  type HeadingCase,
  type HeadingPosition,
  type HeadingUnderline,
  type LetterheadConfig,
  type TemplateHeadingStyle,
} from "@/lib/document-studio";

interface Props {
  value?: Partial<TemplateHeadingStyle>;
  onChange: (next: TemplateHeadingStyle) => void;
  letterhead: Pick<LetterheadConfig, "headingColor" | "secondaryColor">;
  sampleTitle: string;
  disabled?: boolean;
}

const POSITIONS: Array<{ id: HeadingPosition; label: string; hint: string }> = [
  { id: "TOP", label: "Top (after Ref / Date)", hint: "Classic title under the Ref No. & Date bar" },
  { id: "AFTER_RECIPIENT", label: "Subject Position", hint: "After the “To,” recipient block, right before Subject / body" },
  { id: "HIDDEN", label: "Hide Heading", hint: "Heading is not printed" },
];

const UNDERLINES: Array<{ id: HeadingUnderline; label: string }> = [
  { id: "NONE", label: "None" },
  { id: "TEXT", label: "Underline Text" },
  { id: "BORDER", label: "Line Below" },
  { id: "DOUBLE", label: "Double Line" },
];

const CASES: Array<{ id: HeadingCase; label: string }> = [
  { id: "UPPER", label: "UPPERCASE" },
  { id: "TITLE", label: "Title Case" },
  { id: "AS_TYPED", label: "As Typed" },
];

/** Bold / italic / underline / color / position controls for a template heading. */
export default function HeadingStyleEditor({
  value,
  onChange,
  letterhead,
  sampleTitle,
  disabled,
}: Props) {
  const s = normalizeHeadingStyle(value);
  const set = (patch: Partial<TemplateHeadingStyle>) =>
    onChange(normalizeHeadingStyle({ ...s, ...patch }));

  const pill = (active: boolean) =>
    `px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
      active
        ? "bg-indigo-600 text-white border-indigo-600"
        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
    }`;
  const iconBtn = (active: boolean) =>
    `p-1.5 rounded-md border cursor-pointer disabled:opacity-50 ${
      active
        ? "bg-indigo-600 border-indigo-600 text-white"
        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
    }`;

  const preview = getHeadingRender(sampleTitle || "DOCUMENT HEADING", s, letterhead);
  const toReact = (d: Record<string, string>) => {
    const o: Record<string, string> = {};
    for (const [k, v] of Object.entries(d)) {
      o[k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
    }
    return o as React.CSSProperties;
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-800">
          Heading Style &amp; Position
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_HEADING_STYLE })}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        )}
      </div>

      {/* Position */}
      <div>
        <div className="text-[11px] font-semibold text-slate-600 mb-1.5">Position</div>
        <div className="flex flex-wrap gap-1.5">
          {POSITIONS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.hint}
              disabled={disabled}
              onClick={() => set({ position: p.id })}
              className={pill(s.position === p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[10.5px] text-slate-500">
          {POSITIONS.find((p) => p.id === s.position)?.hint}
        </p>
      </div>

      {s.position !== "HIDDEN" && (
        <>
          {/* Text formatting */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => set({ bold: !s.bold })}
              className={iconBtn(s.bold)}
              title="Bold"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => set({ italic: !s.italic })}
              className={iconBtn(s.italic)}
              title="Italic"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-5 bg-slate-200 mx-1" />
            {(
              [
                { id: "LEFT", Icon: AlignLeft },
                { id: "CENTER", Icon: AlignCenter },
                { id: "RIGHT", Icon: AlignRight },
              ] as Array<{ id: HeadingAlign; Icon: typeof AlignLeft }>
            ).map(({ id, Icon }) => (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => set({ align: id })}
                className={iconBtn(s.align === id)}
                title={`Align ${id.toLowerCase()}`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
            <span className="w-px h-5 bg-slate-200 mx-1" />
            {CASES.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={disabled}
                onClick={() => set({ textCase: c.id })}
                className={pill(s.textCase === c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* Size, spacing, color */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Size ({s.fontSizePt}pt)
              </label>
              <input
                type="range"
                min={9}
                max={24}
                step={0.5}
                disabled={disabled}
                value={s.fontSizePt}
                onChange={(e) => set({ fontSizePt: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Letter Spacing
              </label>
              <input
                type="range"
                min={0}
                max={0.3}
                step={0.01}
                disabled={disabled}
                value={s.letterSpacingEm}
                onChange={(e) => set({ letterSpacingEm: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Space Around ({s.spacingPx}px)
              </label>
              <input
                type="range"
                min={0}
                max={30}
                disabled={disabled}
                value={s.spacingPx}
                onChange={(e) => set({ spacingPx: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-600">
                  Text Color
                </label>
                {s.color && !disabled && (
                  <button
                    type="button"
                    onClick={() => set({ color: "" })}
                    className="text-[10px] text-indigo-600 hover:underline cursor-pointer"
                  >
                    Theme
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  disabled={disabled}
                  value={s.color || letterhead.headingColor}
                  onChange={(e) => set({ color: e.target.value })}
                  className="h-7 w-9 rounded-md border border-slate-200 cursor-pointer"
                />
                <span className="text-[10px] text-slate-500">
                  {s.color || "Theme heading"}
                </span>
              </div>
            </div>
          </div>

          {/* Underline */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-slate-600">Underline</div>
            <div className="flex flex-wrap gap-1.5">
              {UNDERLINES.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => set({ underline: u.id })}
                  className={pill(s.underline === u.id)}
                >
                  {u.label}
                </button>
              ))}
            </div>
            {s.underline !== "NONE" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-600">
                      Underline Color
                    </label>
                    {s.underlineColor && !disabled && (
                      <button
                        type="button"
                        onClick={() => set({ underlineColor: "" })}
                        className="text-[10px] text-indigo-600 hover:underline cursor-pointer"
                      >
                        Theme
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      disabled={disabled}
                      value={s.underlineColor || letterhead.secondaryColor}
                      onChange={(e) => set({ underlineColor: e.target.value })}
                      className="h-7 w-9 rounded-md border border-slate-200 cursor-pointer"
                    />
                    <span className="text-[10px] text-slate-500">
                      {s.underlineColor || "Theme accent"}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Thickness ({s.underlineThicknessPx}px)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    disabled={disabled}
                    value={s.underlineThicknessPx}
                    onChange={(e) =>
                      set({ underlineThicknessPx: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Mini preview */}
          <div className="rounded-lg bg-white border border-slate-200 px-3">
            <div style={toReact(preview.wrapper)}>
              <span style={toReact(preview.span)}>{preview.text}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
