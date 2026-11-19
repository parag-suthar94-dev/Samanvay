"use client";

import React, { useRef } from "react";
import { Check, RotateCcw, RotateCw } from "lucide-react";
import { fitPlacementToRatio, type AssetPlacement } from "@/lib/document-studio";

interface Props {
  placement: AssetPlacement;
  /** Real width ÷ height ratio of the uploaded image (locks proportional resize & Fit Ratio). */
  intrinsicRatio?: number | null;
  editable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onDeselect?: () => void;
  label: string;
  onChange?: (next: AssetPlacement) => void;
  /** Rendered content (image or placeholder) — fills the box. */
  children: React.ReactNode;
}

type ResizeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
type Mode = "move" | "rotate" | ResizeHandle;

const HANDLES: Array<{ id: ResizeHandle; cls: string; cursor: string }> = [
  { id: "nw", cls: "-left-1.5 -top-1.5", cursor: "nwse-resize" },
  { id: "ne", cls: "-right-1.5 -top-1.5", cursor: "nesw-resize" },
  { id: "sw", cls: "-left-1.5 -bottom-1.5", cursor: "nesw-resize" },
  { id: "se", cls: "-right-1.5 -bottom-1.5", cursor: "nwse-resize" },
  { id: "n", cls: "left-1/2 -translate-x-1/2 -top-1.5", cursor: "ns-resize" },
  { id: "s", cls: "left-1/2 -translate-x-1/2 -bottom-1.5", cursor: "ns-resize" },
  { id: "w", cls: "top-1/2 -translate-y-1/2 -left-1.5", cursor: "ew-resize" },
  { id: "e", cls: "top-1/2 -translate-y-1/2 -right-1.5", cursor: "ew-resize" },
];

const norm = (deg: number) => {
  let d = Math.round(deg) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
};

/**
 * Signature / stamp box: click to select (stays selected until you click empty
 * page space, press Esc or "Done"), drag to move, handles to resize, top knob to
 * rotate (Shift = 15° steps), or type exact values in the floating toolbar.
 */
export default function DraggableSignAsset({
  placement,
  intrinsicRatio,
  editable = false,
  selected = false,
  onSelect,
  onDeselect,
  label,
  onChange,
  children,
}: Props) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{
    mode: Mode;
    startX: number;
    startY: number;
    start: AssetPlacement;
    scale: number;
    cx: number;
    cy: number;
  } | null>(null);

  const rot = placement.rotation || 0;
  const showChrome = editable && selected;

  const begin = (e: React.PointerEvent, mode: Mode) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    if (!selected) onSelect?.();
    if (!onChange) return;
    const el = outerRef.current;
    const rect = el?.getBoundingClientRect();
    const scale =
      el && rect && el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1;
    drag.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      start: { ...placement, rotation: rot },
      scale: scale || 1,
      cx: rect ? rect.left + rect.width / 2 : 0,
      cy: rect ? rect.top + rect.height / 2 : 0,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !onChange) return;
    const s = d.start;

    if (d.mode === "rotate") {
      let ang =
        (Math.atan2(e.clientY - d.cy, e.clientX - d.cx) * 180) / Math.PI + 90;
      if (e.shiftKey) ang = Math.round(ang / 15) * 15;
      onChange({ ...s, rotation: norm(ang) });
      return;
    }

    const dx = (e.clientX - d.startX) / d.scale;
    const dy = (e.clientY - d.startY) / d.scale;

    if (d.mode === "move") {
      onChange({ ...s, x: Math.round(s.x + dx), y: Math.round(s.y + dy) });
      return;
    }

    // Resize in the box's own (rotated) frame, keeping the opposite side fixed.
    const a = ((s.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    const hd = d.mode;
    const sx = hd.includes("e") ? 1 : hd.includes("w") ? -1 : 0;
    const sy = hd.includes("s") ? 1 : hd.includes("n") ? -1 : 0;

    let w = s.w + sx * lx;
    let h = s.h + sy * ly;
    const corner = sx !== 0 && sy !== 0;
    if (corner && (s.keepAspect || e.shiftKey)) {
      const ratio =
        intrinsicRatio && intrinsicRatio > 0
          ? intrinsicRatio
          : s.w / Math.max(1, s.h);
      const k = Math.max(w / Math.max(1, s.w), h / Math.max(1, s.h));
      w = s.w * k;
      h = w / ratio;
    }
    w = Math.max(16, w);
    h = Math.max(12, h);

    const cx0 = s.x + s.w / 2;
    const cy0 = s.y + s.h / 2;
    const rotate = (px: number, py: number) => [
      px * cos - py * sin,
      px * sin + py * cos,
    ];
    const [ax, ay] = rotate((-sx * s.w) / 2, (-sy * s.h) / 2);
    const anchorX = cx0 + ax;
    const anchorY = cy0 + ay;
    const [bx, by] = rotate((-sx * w) / 2, (-sy * h) / 2);
    const ncx = anchorX - bx;
    const ncy = anchorY - by;

    onChange({
      ...s,
      x: Math.round(ncx - w / 2),
      y: Math.round(ncy - h / 2),
      w: Math.round(w),
      h: Math.round(h),
      // Side handles = free stretch; Shift+corner re-locks real aspect ratio
      keepAspect: corner ? Boolean(s.keepAspect || e.shiftKey) : false,
    });
  };

  const end = () => {
    drag.current = null;
  };

  const setRotation = (deg: number) =>
    onChange?.({ ...placement, rotation: norm(deg) });

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      ref={outerRef}
      data-sign-asset=""
      className="absolute"
      style={{
        left: placement.x,
        top: placement.y,
        width: placement.w,
        height: placement.h,
        zIndex: showChrome ? 40 : editable ? 30 : undefined,
      }}
    >
      {/* Rotated box (image + handles) */}
      <div
        className={`relative h-full w-full ${
          editable ? "sign-asset-editable group cursor-move" : ""
        } ${
          showChrome
            ? "outline-2 outline-dashed outline-indigo-500"
            : editable
            ? "outline-1 outline-dashed outline-transparent hover:outline-indigo-300"
            : ""
        }`}
        style={{
          transform: rot ? `rotate(${rot}deg)` : undefined,
          transformOrigin: "center center",
          touchAction: editable ? "none" : undefined,
        }}
        onPointerDown={(e) => begin(e, "move")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        title={
          editable && !selected ? `${label} — click to select` : undefined
        }
      >
        {children}

        {showChrome && (
          <>
            {/* Rotation knob */}
            <span className="no-print pointer-events-none absolute left-1/2 -top-5 h-4 w-px -translate-x-1/2 bg-indigo-500" />
            <span
              onPointerDown={(e) => begin(e, "rotate")}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className="no-print absolute left-1/2 -top-8 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-indigo-600 bg-white shadow flex items-center justify-center"
              style={{ cursor: "grab" }}
              title="Drag to rotate (Shift = 15° steps)"
            >
              <RotateCw className="h-2.5 w-2.5 text-indigo-600" />
            </span>
            {HANDLES.map((hd) => (
              <span
                key={hd.id}
                onPointerDown={(e) => begin(e, hd.id)}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                className={`no-print absolute ${hd.cls} h-3 w-3 rounded-sm border border-white bg-indigo-600 shadow`}
                style={{ cursor: hd.cursor }}
              />
            ))}
          </>
        )}
      </div>

      {/* Floating toolbar (not rotated) */}
      {showChrome && (
        <div
          className="no-print absolute left-0 top-full mt-3 z-50 flex items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-white px-1.5 py-1 text-[10px] font-semibold text-slate-700 shadow-lg"
          onPointerDown={stop}
          onClick={stop}
        >
          <span className="text-indigo-700 pr-1">{label}</span>
          <button
            type="button"
            onClick={() => setRotation(rot - 15)}
            className="p-0.5 rounded hover:bg-slate-100 cursor-pointer"
            title="Rotate −15°"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <input
            type="number"
            value={rot}
            step={1}
            onChange={(e) => setRotation(Number(e.target.value) || 0)}
            onKeyDown={stop}
            className="w-12 rounded border border-slate-200 px-1 py-0.5 text-[10px]"
            title="Rotation in degrees"
          />
          <span>°</span>
          <button
            type="button"
            onClick={() => setRotation(rot + 15)}
            className="p-0.5 rounded hover:bg-slate-100 cursor-pointer"
            title="Rotate +15°"
          >
            <RotateCw className="h-3 w-3" />
          </button>
          {rot !== 0 && (
            <button
              type="button"
              onClick={() => setRotation(0)}
              className="px-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
            >
              0°
            </button>
          )}
          <span className="mx-0.5 h-3 w-px bg-slate-200" />
          <span className="text-slate-400">
            {placement.w}×{placement.h}
          </span>
          {!placement.keepAspect &&
            Boolean(intrinsicRatio && intrinsicRatio > 0) && (
              <button
                type="button"
                onClick={() =>
                  onChange?.(
                    fitPlacementToRatio(
                      { ...placement, keepAspect: true },
                      intrinsicRatio
                    )
                  )
                }
                className="px-1.5 py-0.5 rounded border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                title="Restore real uploaded image height/width ratio"
              >
                Fit Ratio
              </button>
            )}
          <button
            type="button"
            onClick={() => onDeselect?.()}
            className="ml-1 inline-flex items-center gap-0.5 rounded bg-indigo-600 px-1.5 py-0.5 text-white cursor-pointer"
            title="Deselect (Esc)"
          >
            <Check className="h-3 w-3" />
            Done
          </button>
        </div>
      )}
    </div>
  );
}
