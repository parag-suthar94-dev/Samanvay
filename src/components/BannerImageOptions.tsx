"use client";

import React, { useEffect, useState } from "react";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import {
  BANNER_FIT_OPTIONS,
  BANNER_SPAN_OPTIONS,
  computeBannerAutoHeightPx,
  type BannerImageAlign,
  type BannerImageFit,
  type BannerImageSpan,
} from "@/lib/document-studio";
import { measureImageSize } from "@/lib/image-tools";

interface Props {
  which: "HEADER" | "FOOTER";
  imageUrl?: string | null;
  fit: BannerImageFit;
  span: BannerImageSpan;
  align: BannerImageAlign;
  heightPx: number;
  minHeight: number;
  maxHeight: number;
  pageMarginMm: number;
  disabled?: boolean;
  onChange: (next: {
    fit?: BannerImageFit;
    span?: BannerImageSpan;
    align?: BannerImageAlign;
    heightPx?: number;
  }) => void;
}

/** Fit / Fill / Stretch / Original + Margin / Edge-to-Edge / Full-Bleed controls for banner images. */
export default function BannerImageOptions({
  which,
  imageUrl,
  fit,
  span,
  align,
  heightPx,
  minHeight,
  maxHeight,
  pageMarginMm,
  disabled,
  onChange,
}: Props) {
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    if (!imageUrl) {
      setNatural(null);
      return;
    }
    measureImageSize(imageUrl)
      .then((sz) => {
        if (!cancelled) setNatural(sz);
      })
      .catch(() => {
        if (!cancelled) setNatural(null);
      });
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  const autoHeightPx = natural
    ? computeBannerAutoHeightPx(
        natural.width,
        natural.height,
        span,
        pageMarginMm,
        minHeight,
        maxHeight
      )
    : null;
  const pill = (active: boolean) =>
    `px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
      active
        ? "bg-indigo-600 text-white border-indigo-600"
        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
    }`;

  const boxWidthMm = span === "WITHIN_MARGINS" ? 210 - pageMarginMm * 2 : 210;
  const recommendedPx = Math.round((boxWidthMm / 25.4) * 300);
  const showAlign = fit === "CONTAIN" || fit === "ORIGINAL" || fit === "COVER";

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div>
        <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
          Image Sizing
        </div>
        <div className="flex flex-wrap gap-1.5">
          {BANNER_FIT_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              title={o.hint}
              disabled={disabled}
              onClick={() => onChange({ fit: o.id })}
              className={pill((fit || "CONTAIN") === o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[10.5px] text-slate-500">
          {BANNER_FIT_OPTIONS.find((o) => o.id === (fit || "CONTAIN"))?.hint}
        </p>
      </div>

      <div>
        <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
          Placement on A4 Page
        </div>
        <div className="flex flex-wrap gap-1.5">
          {BANNER_SPAN_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              title={o.hint}
              disabled={disabled}
              onClick={() => {
                if (
                  natural &&
                  autoHeightPx !== null &&
                  Math.abs(heightPx - autoHeightPx) <= 2
                ) {
                  const nextAutoH = computeBannerAutoHeightPx(
                    natural.width,
                    natural.height,
                    o.id,
                    pageMarginMm,
                    minHeight,
                    maxHeight
                  );
                  onChange({ span: o.id, heightPx: nextAutoH });
                } else {
                  onChange({ span: o.id });
                }
              }}
              className={pill((span || "WITHIN_MARGINS") === o.id)}
            >
              {o.id === "FULL_BLEED"
                ? which === "HEADER"
                  ? "Full Bleed (Top + Sides)"
                  : "Full Bleed (Bottom + Sides)"
                : o.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[10.5px] text-slate-500">
          {BANNER_SPAN_OPTIONS.find((o) => o.id === (span || "WITHIN_MARGINS"))?.hint}
          {" · "}Image box width: <strong>{boxWidthMm} mm</strong>
        </p>
      </div>

      {showAlign && (
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-600">Align</span>
          {(
            [
              { id: "LEFT", Icon: AlignLeft },
              { id: "CENTER", Icon: AlignCenter },
              { id: "RIGHT", Icon: AlignRight },
            ] as Array<{ id: BannerImageAlign; Icon: typeof AlignLeft }>
          ).map(({ id, Icon }) => (
            <button
              key={id}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ align: id })}
              className={`p-1.5 rounded-md border cursor-pointer ${
                (align || "CENTER") === id
                  ? "bg-indigo-600 border-indigo-600 text-white"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
              title={id.toLowerCase()}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <label className="block text-[11px] font-semibold text-slate-600">
            {fit === "COVER" || fit === "STRETCH" ? "Image Height" : "Max Image Height"} (
            {heightPx}px ≈ {Math.round((heightPx / 96) * 25.4)} mm)
          </label>
          {!disabled &&
            natural &&
            autoHeightPx !== null &&
            Math.abs(heightPx - autoHeightPx) > 2 && (
              <button
                type="button"
                onClick={() => onChange({ heightPx: autoHeightPx })}
                className="text-[10.5px] font-semibold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                title={`Real image size: ${natural.width}×${natural.height}px`}
              >
                Match Image Ratio ({autoHeightPx}px)
              </button>
            )}
        </div>
        <input
          type="range"
          min={minHeight}
          max={maxHeight}
          disabled={disabled}
          value={heightPx}
          onChange={(e) => onChange({ heightPx: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      <p className="text-[10.5px] text-slate-500">
        Tip: for crisp print, use an image about <strong>{recommendedPx}px wide</strong>{" "}
        (300 DPI for {boxWidthMm} mm).
      </p>
    </div>
  );
}
