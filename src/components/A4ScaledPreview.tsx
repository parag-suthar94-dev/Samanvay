"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Exact A4 portrait dimensions at 96 CSS px/in: 210mm × 297mm. */
export const A4_WIDTH_PX = (210 / 25.4) * 96; // ≈ 793.70px
export const A4_HEIGHT_PX = (297 / 25.4) * 96; // ≈ 1122.52px

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface Props {
  children: React.ReactNode;
  /** Upper bound for automatic fit zoom (1 = 100% real A4 size). */
  maxScale?: number;
  showPageGuides?: boolean;
  showStatusFooter?: boolean;
  className?: string;
}

/**
 * Renders its child at TRUE A4 portrait geometry (210mm × 297mm) and visually
 * scales the already-laid-out A4 sheet to fit the available pane width.
 *
 * Because CSS `transform: scale(...)` is applied AFTER browser layout, every
 * preview surface (Letterhead Setup, Template Editor, Document Studio) exhibits
 * 100% identical line wraps, margins, contact strip flow, font proportions, and
 * page breaks as the printed / saved A4 PDF.
 */
export default function A4ScaledPreview({
  children,
  maxScale = 1,
  showPageGuides = true,
  showStatusFooter = true,
  className = "",
}: Props) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(1);
  const [zoomMode, setZoomMode] = useState<"FIT" | "ACTUAL">("FIT");
  const [contentHeight, setContentHeight] = useState(A4_HEIGHT_PX);
  const [sheetCount, setSheetCount] = useState(0);

  useIsoLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const measure = () => {
      const available = outer.clientWidth;
      if (available > 0) {
        setFitScale(Math.min(maxScale, available / A4_WIDTH_PX));
      }
      setContentHeight(Math.max(A4_HEIGHT_PX, inner.scrollHeight));
      setSheetCount(inner.querySelectorAll(".letterhead-print-sheet").length);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [maxScale]);

  const activeScale = zoomMode === "ACTUAL" ? 1 : fitScale;
  const pageCount =
    sheetCount > 0
      ? sheetCount
      : Math.max(1, Math.ceil(contentHeight / A4_HEIGHT_PX - 0.01));
  const drawGuides = showPageGuides && sheetCount === 0;
  const canToggleActual = fitScale < 0.985;

  return (
    <div ref={outerRef} className={`a4-preview-outer w-full ${className}`}>
      <div
        className={
          zoomMode === "ACTUAL" && fitScale < 1
            ? "w-full overflow-x-auto pb-2"
            : "w-full overflow-hidden"
        }
      >
        <div
          className="a4-preview-stage relative mx-auto"
          style={{
            width: A4_WIDTH_PX * activeScale,
            height: contentHeight * activeScale,
          }}
        >
          <div
            ref={innerRef}
            className="a4-preview-scaler absolute top-0 left-0"
            style={{
              width: A4_WIDTH_PX,
              transform: `scale(${activeScale})`,
              transformOrigin: "top left",
            }}
          >
            {children}

            {drawGuides &&
              pageCount > 1 &&
              Array.from({ length: pageCount - 1 }).map((_, i) => (
                <div
                  key={i}
                  className="no-print pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                  style={{ top: A4_HEIGHT_PX * (i + 1) }}
                >
                  <div className="flex-1 border-t-2 border-dashed border-rose-400/75" />
                  <span className="mx-2 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-600 shadow-2xs">
                    A4 Page {i + 2} Break (297 mm)
                  </span>
                  <div className="flex-1 border-t-2 border-dashed border-rose-400/75" />
                </div>
              ))}
          </div>
        </div>
      </div>

      {showStatusFooter && (
        <div className="no-print mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[10.5px] font-medium text-slate-500">
          <span>
            A4 Paper · 210 × 297 mm ·{" "}
            {Math.round(activeScale * 100) === 100
              ? "100% Actual A4 Size"
              : `Scaled ${Math.round(activeScale * 100)}% to fit pane (1:1 A4 layout)`}
            {pageCount > 1 ? ` · ${pageCount} A4 pages` : " · 1 A4 page"}
          </span>

          {canToggleActual && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setZoomMode("FIT")}
                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                  zoomMode === "FIT"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                Fit ({Math.round(fitScale * 100)}%)
              </button>
              <button
                type="button"
                onClick={() => setZoomMode("ACTUAL")}
                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                  zoomMode === "ACTUAL"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                100% A4
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
