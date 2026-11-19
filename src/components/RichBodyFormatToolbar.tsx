"use client";

import React, { useMemo, useState } from "react";
import {
  parseRichDocumentBody,
  updateRichBlockColor,
} from "@/lib/document-studio";
import {
  Bold,
  ChevronDown,
  ChevronUp,
  Eraser,
  Highlighter,
  Layers,
  Palette,
  Pilcrow,
  Table2,
  Type,
} from "lucide-react";

const QUICK_SWATCHES = [
  "#0f172a",
  "#312e81",
  "#4f46e5",
  "#0284c7",
  "#059669",
  "#dc2626",
  "#d97706",
  "#7c3aed",
];

interface Props {
  value: string;
  onChange: (nextValue: string) => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  disabled?: boolean;
  includePlaceholdersInSampleTable?: boolean;
}

function getCursorBlockIndex(text: string, cursorOffset: number): number {
  const regex = /\n\n+/g;
  let blockIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (cursorOffset <= match.index) {
      return blockIdx;
    }
    blockIdx++;
  }
  return blockIdx;
}

export default function RichBodyFormatToolbar({
  value,
  onChange,
  textareaRef,
  disabled = false,
  includePlaceholdersInSampleTable = false,
}: Props) {
  const [pickedColor, setPickedColor] = useState("#4f46e5");
  const [useBgHighlight, setUseBgHighlight] = useState(false);
  const [pickedBg, setPickedBg] = useState("#eef2ff");
  const [showBlockStyler, setShowBlockStyler] = useState(false);
  const [showTableMenu, setShowTableMenu] = useState(false);
  const [tableHeaderCol, setTableHeaderCol] = useState("#312e81");
  const [tableBgCol, setTableBgCol] = useState("#f8fafc");
  const [tableTextCol, setTableTextCol] = useState("#1e293b");

  const blocks = useMemo(() => parseRichDocumentBody(value), [value]);

  const applyBold = () => {
    if (disabled) return;
    const el = textareaRef?.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = value.slice(start, end) || "bold text";
    const wrapped =
      selected.startsWith("**") && selected.endsWith("**") && selected.length > 4
        ? selected.slice(2, -2)
        : `**${selected}**`;
    const next = value.slice(0, start) + wrapped + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, start + wrapped.length);
    });
  };

  const applyColorToSelectionOrLine = () => {
    if (disabled) return;
    const el = textareaRef?.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;

    if (start !== end) {
      // Wrap selected text with inline [color=#... bg=#...]...[/color]
      const rawSel = value.slice(start, end);
      const stripped = rawSel
        .replace(/^\[(color|span|bg)[^\]]*\]/i, "")
        .replace(/\[\/(color|span|bg)\]$/i, "");
      const tagOpen = useBgHighlight
        ? `[color=${pickedColor} bg=${pickedBg}]`
        : `[color=${pickedColor}]`;
      const wrapped = `${tagOpen}${stripped}[/color]`;
      const next = value.slice(0, start) + wrapped + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el?.focus();
        el?.setSelectionRange(start, start + wrapped.length);
      });
      return;
    }

    // No text selected -> color the single line where cursor sits!
    const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const nextNewline = value.indexOf("\n", start);
    const lineEnd = nextNewline === -1 ? value.length : nextNewline;
    const currentLine = value.slice(lineStart, lineEnd);
    if (!currentLine.trim() || /^\[(p|table)/i.test(currentLine.trim())) return;

    const cleanLine = currentLine
      .replace(/^\[line[^\]]*\]/i, "")
      .replace(/\[\/line\]$/i, "");
    const attrs = useBgHighlight
      ? `color=${pickedColor} bg=${pickedBg}`
      : `color=${pickedColor}`;
    const updatedLine = `[line ${attrs}]${cleanLine}[/line]`;
    const next = value.slice(0, lineStart) + updatedLine + value.slice(lineEnd);
    onChange(next);
  };

  const applyColorToCurrentParagraphOrTable = () => {
    if (disabled) return;
    const el = textareaRef?.current;
    const pos = el?.selectionStart ?? 0;
    const blkIdx = getCursorBlockIndex(value, pos);
    const next = updateRichBlockColor(value, blkIdx, {
      color: pickedColor,
      bg: useBgHighlight ? pickedBg : undefined,
    });
    onChange(next);
  };

  const clearFormattingOnSelectionOrBlock = () => {
    if (disabled) return;
    const el = textareaRef?.current;
    const start = el?.selectionStart ?? 0;
    const end = el?.selectionEnd ?? 0;

    if (start !== end) {
      const cleaned = value
        .slice(start, end)
        .replace(/\[(color|span|bg|line)[^\]]*\]/gi, "")
        .replace(/\[\/(color|span|bg|line)\]/gi, "");
      onChange(value.slice(0, start) + cleaned + value.slice(end));
      return;
    }

    const blkIdx = getCursorBlockIndex(value, start);
    const resetBlock = updateRichBlockColor(value, blkIdx, {
      color: null,
      bg: null,
      textColor: null,
    });
    // Also strip [line ...] tags inside this block if any
    const rawParts = resetBlock.split(/\n\n+/);
    if (rawParts[blkIdx]) {
      rawParts[blkIdx] = rawParts[blkIdx]
        .replace(/\[line[^\]]*\]/gi, "")
        .replace(/\[\/line\]/gi, "");
    }
    onChange(rawParts.join("\n\n"));
  };

  const insertStyledTable = (preset: "GENERIC" | "COMPENSATION") => {
    if (disabled) return;
    const el = textareaRef?.current;
    const pos = el?.selectionStart ?? value.length;

    const tableText =
      preset === "COMPENSATION" && includePlaceholdersInSampleTable
        ? `[table color=${tableHeaderCol} bg=${tableBgCol} text=${tableTextCol}]\n| Salary Component | Monthly Amount | Annualized |\n| Basic Salary | {{basic_salary}} | — |\n| House Rent Allowance (HRA) | {{hra_salary}} | — |\n| Special Allowance | {{special_allowance}} | — |\n| **Gross Compensation** | **{{monthly_salary}}** | **{{annual_ctc}}** |`
        : preset === "COMPENSATION"
        ? `[table color=${tableHeaderCol} bg=${tableBgCol} text=${tableTextCol}]\n| Particulars | Monthly (₹) | Remarks |\n| Basic Salary | ₹25,000 | Fixed Component |\n| HRA & Allowances | ₹25,000 | Standard Allowance |\n| **Total Gross** | **₹50,000** | **Subject to Policy** |`
        : `[table color=${tableHeaderCol} bg=${tableBgCol} text=${tableTextCol}]\n| Column 1 | Column 2 | Column 3 |\n| Item A | Details A | Status A |\n| Item B | Details B | Status B |`;

    const prefix = pos > 0 && !value.slice(0, pos).endsWith("\n\n") ? "\n\n" : "";
    const suffix =
      pos < value.length && !value.slice(pos).startsWith("\n\n") ? "\n\n" : "";
    const next =
      value.slice(0, pos) + `${prefix}${tableText}${suffix}` + value.slice(pos);
    onChange(next);
    setShowTableMenu(false);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        {/* Left: Bold + Color Swatches + Color Picker */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={applyBold}
            title="Bold selected text (**bold**)"
            className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Bold className="w-3 h-3" />
            <span>Bold</span>
          </button>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
            <Palette className="w-3 h-3 text-indigo-600" />
            <span className="text-[10px] font-semibold text-slate-600">
              Text:
            </span>
            <input
              type="color"
              disabled={disabled}
              value={pickedColor}
              onChange={(e) => setPickedColor(e.target.value)}
              className="w-5 h-5 rounded border-0 p-0 cursor-pointer bg-transparent"
              title="Pick text / accent color"
            />
            <div className="hidden sm:flex items-center gap-1 ml-1">
              {QUICK_SWATCHES.map((sw) => (
                <button
                  key={sw}
                  type="button"
                  disabled={disabled}
                  onClick={() => setPickedColor(sw)}
                  className={`w-3.5 h-3.5 rounded-full cursor-pointer transition ${
                    pickedColor.toLowerCase() === sw
                      ? "ring-2 ring-offset-1 ring-indigo-500 scale-110"
                      : ""
                  }`}
                  style={{ backgroundColor: sw }}
                  title={sw}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
            <input
              type="checkbox"
              disabled={disabled}
              checked={useBgHighlight}
              onChange={(e) => setUseBgHighlight(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
              title="Also apply background highlight tint"
            />
            <Highlighter className="w-3 h-3 text-amber-600" />
            <span className="text-[10px] font-semibold text-slate-600">
              Bg:
            </span>
            <input
              type="color"
              disabled={disabled}
              value={pickedBg}
              onChange={(e) => {
                setPickedBg(e.target.value);
                setUseBgHighlight(true);
              }}
              className="w-5 h-5 rounded border-0 p-0 cursor-pointer bg-transparent"
              title="Highlight / Callout background color"
            />
          </div>
        </div>

        {/* Right: Apply to Line / Paragraph / Table / Block Styler */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={applyColorToSelectionOrLine}
            title="Colors selected words, or the single line where your cursor is"
            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Type className="w-3 h-3" />
            <span>Color Selection / Line</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={applyColorToCurrentParagraphOrTable}
            title="Colors the entire paragraph (or table) where your cursor is"
            className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-700 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Pilcrow className="w-3 h-3" />
            <span>Color Paragraph / Table</span>
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setShowTableMenu((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Table2 className="w-3 h-3 text-indigo-600" />
              <span>+ Table</span>
            </button>

            {showTableMenu && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white border border-slate-200 shadow-xl p-3 z-30 space-y-2.5">
                <div className="text-[11px] font-bold text-slate-800">
                  Insert Styled Table at Cursor
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div>
                    <label className="block text-slate-500 mb-0.5">
                      Header
                    </label>
                    <input
                      type="color"
                      value={tableHeaderCol}
                      onChange={(e) => setTableHeaderCol(e.target.value)}
                      className="w-full h-6 rounded cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-0.5">
                      Row Tint
                    </label>
                    <input
                      type="color"
                      value={tableBgCol}
                      onChange={(e) => setTableBgCol(e.target.value)}
                      className="w-full h-6 rounded cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-0.5">
                      Cell Text
                    </label>
                    <input
                      type="color"
                      value={tableTextCol}
                      onChange={(e) => setTableTextCol(e.target.value)}
                      className="w-full h-6 rounded cursor-pointer"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => insertStyledTable("GENERIC")}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer text-left"
                  >
                    + Insert 3-Column Custom Table
                  </button>
                  <button
                    type="button"
                    onClick={() => insertStyledTable("COMPENSATION")}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold cursor-pointer text-left"
                  >
                    + Insert Salary / CTC Table
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={clearFormattingOnSelectionOrBlock}
            title="Clear custom color from selection or current paragraph/table"
            className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Eraser className="w-3 h-3" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBlockStyler((v) => !v)}
            className={`px-2.5 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
              showBlockStyler
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>Per-Block Colors ({blocks.length})</span>
            {showBlockStyler ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive Per-Paragraph & Per-Table Color Styler */}
      {showBlockStyler && blocks.length > 0 && (
        <div className="pt-2 border-t border-slate-200 space-y-1.5 max-h-52 overflow-y-auto pr-1">
          <div className="text-[10px] font-semibold text-slate-500">
            Pick colors for any single Paragraph or single Table independently:
          </div>
          {blocks.map((blk, idx) => (
            <div
              key={blk.rawBlockIndex}
              className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px]"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                    blk.kind === "TABLE"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-indigo-50 text-indigo-700"
                  }`}
                >
                  {blk.kind === "TABLE" ? `Table ${idx + 1}` : `Para ${idx + 1}`}
                </span>
                <span className="truncate text-slate-700">
                  {blk.previewLabel}
                </span>
              </div>

              {blk.kind === "TABLE" ? (
                <div className="flex items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <span>Header</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={blk.headerColor || "#312e81"}
                      onChange={(e) =>
                        onChange(
                          updateRichBlockColor(value, blk.rawBlockIndex, {
                            color: e.target.value,
                          })
                        )
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 p-0"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <span>Row Bg</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={blk.bg || "#f8fafc"}
                      onChange={(e) =>
                        onChange(
                          updateRichBlockColor(value, blk.rawBlockIndex, {
                            bg: e.target.value,
                          })
                        )
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 p-0"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <span>Text</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={blk.textColor || "#1e293b"}
                      onChange={(e) =>
                        onChange(
                          updateRichBlockColor(value, blk.rawBlockIndex, {
                            textColor: e.target.value,
                          })
                        )
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 p-0"
                    />
                  </label>
                  {(blk.headerColor || blk.bg || blk.textColor) && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onChange(
                          updateRichBlockColor(value, blk.rawBlockIndex, {
                            color: null,
                            bg: null,
                            textColor: null,
                          })
                        )
                      }
                      className="text-[10px] text-rose-600 hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <span>Text</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={blk.color || "#1e293b"}
                      onChange={(e) =>
                        onChange(
                          updateRichBlockColor(value, blk.rawBlockIndex, {
                            color: e.target.value,
                          })
                        )
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 p-0"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <span>Bg Box</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={
                        blk.bg && blk.bg !== "transparent" ? blk.bg : "#f8fafc"
                      }
                      onChange={(e) =>
                        onChange(
                          updateRichBlockColor(value, blk.rawBlockIndex, {
                            bg: e.target.value,
                          })
                        )
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 p-0"
                    />
                  </label>
                  {(blk.color || (blk.bg && blk.bg !== "transparent")) && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onChange(
                          updateRichBlockColor(value, blk.rawBlockIndex, {
                            color: null,
                            bg: null,
                          })
                        )
                      }
                      className="text-[10px] text-rose-600 hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
