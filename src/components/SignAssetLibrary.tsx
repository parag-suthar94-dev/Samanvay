"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  Palette,
  RotateCcw,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  DEFAULT_SIGNATURE_PLACEMENT,
  DEFAULT_STAMP_PLACEMENT,
  fitPlacementToRatio,
  type SignAsset,
} from "@/lib/document-studio";
import {
  detectSolidBackground,
  measureImageSize,
  processSignImageDetailed,
} from "@/lib/image-tools";

interface Props {
  title: string;
  kind: "signature" | "stamp";
  items: SignAsset[];
  activeId: string | null;
  disabled?: boolean;
  onChange: (items: SignAsset[], activeId: string | null) => void;
  /** Fired when the active/default item's real image aspect ratio is set or changed. */
  onActiveRatioChange?: (ratio: number) => void;
  onError: (msg: string) => void;
}

const MAX_BYTES = 4 * 1024 * 1024;

const INK_SWATCHES: Array<{ hex: string; name: string }> = [
  { hex: "#000000", name: "Black" },
  { hex: "#1e3a8a", name: "Navy Blue" },
  { hex: "#1d4ed8", name: "Royal Blue" },
  { hex: "#0e7490", name: "Teal" },
  { hex: "#15803d", name: "Green" },
  { hex: "#b91c1c", name: "Red" },
  { hex: "#7e22ce", name: "Purple" },
];

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("read failed"));
    r.readAsDataURL(file);
  });
}

/** Upload & manage multiple signatures or stamps; recolour / remove background; pick default. */
export default function SignAssetLibrary({
  title,
  kind,
  items,
  activeId,
  disabled,
  onChange,
  onActiveRatioChange,
  onError,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const jobRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    []
  );

  const effectiveActive =
    items.find((i) => i.id === activeId)?.id || items[0]?.id || null;

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const files = Array.from(input.files || []);
    input.value = "";
    if (files.length === 0) return;
    setUploading(true);
    const added: SignAsset[] = [];
    for (const f of files) {
      if (!f.type.startsWith("image/")) {
        onError(`${f.name} is not an image.`);
        continue;
      }
      if (f.size > MAX_BYTES) {
        onError(`${f.name} exceeds 4 MB.`);
        continue;
      }
      try {
        const raw = await readAsDataUrl(f);
        // Auto-remove a solid background (white paper scans, coloured boxes…)
        const hasBg = await detectSolidBackground(raw);
        let url = raw;
        let naturalW = 0;
        let naturalH = 0;
        if (hasBg) {
          const out = await processSignImageDetailed(raw, {
            removeBg: true,
            tolerance: 30,
            color: null,
          });
          url = out.url;
          naturalW = out.width;
          naturalH = out.height;
        } else {
          const sz = await measureImageSize(raw);
          naturalW = sz.width;
          naturalH = sz.height;
        }
        const defaultPl =
          kind === "signature"
            ? DEFAULT_SIGNATURE_PLACEMENT
            : DEFAULT_STAMP_PLACEMENT;
        const ratio =
          naturalW > 0 && naturalH > 0 ? naturalW / naturalH : null;
        added.push({
          id: `${kind === "signature" ? "sig" : "stamp"}_${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 7)}`,
          label:
            f.name.replace(/\.[^.]+$/, "").slice(0, 40) ||
            `${kind === "signature" ? "Signature" : "Stamp"} ${
              items.length + added.length + 1
            }`,
          url,
          originalUrl: raw,
          removeBg: hasBg,
          bgTolerance: 30,
          color: "",
          naturalW,
          naturalH,
          placement: fitPlacementToRatio({ ...defaultPl }, ratio),
        });
      } catch {
        onError(`Could not read ${f.name}.`);
      }
    }
    setUploading(false);
    if (added.length) {
      const nextItems = [...itemsRef.current, ...added];
      // Switch active to the newly uploaded asset — each item carries its own placement
      const nextActiveId = added[added.length - 1].id;
      onChange(nextItems, nextActiveId);
      const chosen = added[added.length - 1];
      if (chosen.naturalW && chosen.naturalH) {
        onActiveRatioChange?.(chosen.naturalW / chosen.naturalH);
      }
    }
  };

  /** Update edit settings, then re-render the processed PNG (debounced). */
  const updateEdits = (
    id: string,
    patch: Partial<Pick<SignAsset, "removeBg" | "bgTolerance" | "color">>
  ) => {
    const cur = itemsRef.current.find((x) => x.id === id);
    if (!cur) return;
    const nextItem: SignAsset = {
      ...cur,
      ...patch,
      originalUrl: cur.originalUrl || cur.url,
    };
    onChange(
      itemsRef.current.map((x) => (x.id === id ? nextItem : x)),
      activeRef.current
    );

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const job = ++jobRef.current;
      setBusyId(id);
      try {
        const src = nextItem.originalUrl || nextItem.url;
        const needsWork = nextItem.removeBg || nextItem.color;
        let url = src;
        let naturalW = nextItem.naturalW;
        let naturalH = nextItem.naturalH;
        if (needsWork) {
          const out = await processSignImageDetailed(src, {
            removeBg: Boolean(nextItem.removeBg),
            tolerance: nextItem.bgTolerance ?? 30,
            color: nextItem.color || null,
          });
          url = out.url;
          naturalW = out.width;
          naturalH = out.height;
        } else {
          const sz = await measureImageSize(src);
          naturalW = sz.width;
          naturalH = sz.height;
        }
        if (job !== jobRef.current) return;
        const defaultPl =
          kind === "signature"
            ? DEFAULT_SIGNATURE_PLACEMENT
            : DEFAULT_STAMP_PLACEMENT;
        const ratio =
          naturalW && naturalH ? naturalW / naturalH : null;
        const nextList = itemsRef.current.map((x) =>
          x.id === id
            ? {
                ...x,
                url,
                naturalW,
                naturalH,
                placement: fitPlacementToRatio(
                  { ...(x.placement || defaultPl) },
                  ratio
                ),
              }
            : x
        );
        onChange(nextList, activeRef.current);
        const curActive =
          nextList.find((i) => i.id === activeRef.current)?.id ||
          nextList[0]?.id ||
          null;
        if (curActive === id && ratio) {
          onActiveRatioChange?.(ratio);
        }
      } catch {
        onError("Could not process this image.");
      } finally {
        if (job === jobRef.current) setBusyId(null);
      }
    }, 220);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-700">
          {title} ({items.length})
        </span>
        {!disabled && (
          <label className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-indigo-600" />
            )}
            <span>
              {uploading
                ? "Processing…"
                : `Upload ${kind === "signature" ? "Signatures" : "Stamps"}`}
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              disabled={uploading}
              onChange={handleFiles}
            />
          </label>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-[11px] text-slate-400 italic">
          No {kind === "signature" ? "signatures" : "stamps"} uploaded yet. Select
          one or more images — a white / solid background is removed
          automatically.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {items.map((it) => {
            const active = it.id === effectiveActive;
            const editing = editingId === it.id;
            return (
              <div
                key={it.id}
                className={`rounded-xl border p-2 space-y-1.5 ${
                  editing ? "col-span-2 sm:col-span-3" : ""
                } ${
                  active
                    ? "border-indigo-500 bg-indigo-50/50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className={editing ? "grid grid-cols-1 sm:grid-cols-2 gap-3" : ""}>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        onChange(items, it.id);
                      }}
                      className={`relative block w-full ${
                        editing ? "h-24" : "h-14"
                      } rounded-lg bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] bg-[length:12px_12px] cursor-pointer`}
                      title="Checkerboard = transparent. Click to select & use its saved position/size."
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={it.url}
                        alt={it.label}
                        onLoad={(e) => {
                          const nw = e.currentTarget.naturalWidth;
                          const nh = e.currentTarget.naturalHeight;
                          if (nw && nh && (!it.naturalW || !it.naturalH)) {
                            const defaultPl =
                              kind === "signature"
                                ? DEFAULT_SIGNATURE_PLACEMENT
                                : DEFAULT_STAMP_PLACEMENT;
                            const updated = itemsRef.current.map((x) =>
                              x.id === it.id
                                ? {
                                    ...x,
                                    naturalW: nw,
                                    naturalH: nh,
                                    placement: fitPlacementToRatio(
                                      { ...(x.placement || defaultPl) },
                                      nw / nh
                                    ),
                                  }
                                : x
                            );
                            onChange(updated, activeRef.current);
                          }
                        }}
                        className="h-full w-full object-contain"
                      />
                      {busyId === it.id && (
                        <span className="absolute inset-0 flex items-center justify-center bg-white/50">
                          <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                        </span>
                      )}
                    </button>
                    <input
                      type="text"
                      disabled={disabled}
                      value={it.label}
                      onChange={(e) =>
                        onChange(
                          items.map((x) =>
                            x.id === it.id ? { ...x, label: e.target.value } : x
                          ),
                          effectiveActive
                        )
                      }
                      className="w-full rounded-md border border-slate-200 px-1.5 py-0.5 text-[10.5px]"
                    />
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          onChange(items, it.id);
                        }}
                        className={`text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          active
                            ? "text-indigo-700"
                            : "text-slate-500 hover:text-indigo-700"
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {active ? "Default" : "Set default"}
                      </button>
                      {!disabled && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(editing ? null : it.id)}
                            className={`inline-flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                              editing ? "text-indigo-700" : "text-slate-500 hover:text-indigo-700"
                            }`}
                            title="Colour & background"
                          >
                            <Palette className="w-3.5 h-3.5" />
                            {editing ? "Done" : "Edit"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = items.filter((x) => x.id !== it.id);
                              const nextActive = active
                                ? next[0]?.id || null
                                : effectiveActive;
                              onChange(next, nextActive);
                              if (active && next[0]?.naturalW && next[0]?.naturalH) {
                                onActiveRatioChange?.(
                                  next[0].naturalW / next[0].naturalH
                                );
                              }
                              if (editing) setEditingId(null);
                            }}
                            className="text-rose-500 hover:text-rose-700 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {editing && !disabled && (
                    <div className="space-y-2.5 text-[11px]">
                      {/* Background removal */}
                      <div className="space-y-1">
                        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(it.removeBg)}
                            onChange={(e) =>
                              updateEdits(it.id, { removeBg: e.target.checked })
                            }
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <Wand2 className="w-3.5 h-3.5 text-indigo-600" />
                          Remove background (make transparent)
                        </label>
                        {it.removeBg && (
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-500">
                              <span>Strength</span>
                              <span>{it.bgTolerance ?? 30}</span>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={90}
                              value={it.bgTolerance ?? 30}
                              onChange={(e) =>
                                updateEdits(it.id, {
                                  bgTolerance: Number(e.target.value),
                                })
                              }
                              className="w-full"
                            />
                            <p className="text-[10px] text-slate-400">
                              Increase if paper shading remains; lower if ink edges
                              disappear.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Ink colour */}
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-700">Ink Colour</div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateEdits(it.id, { color: "" })}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer ${
                              !it.color
                                ? "bg-indigo-600 border-indigo-600 text-white"
                                : "bg-white border-slate-200 text-slate-600"
                            }`}
                          >
                            Original
                          </button>
                          {INK_SWATCHES.map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              title={sw.name}
                              onClick={() => updateEdits(it.id, { color: sw.hex })}
                              className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                                it.color?.toLowerCase() === sw.hex
                                  ? "border-indigo-500 ring-2 ring-indigo-200"
                                  : "border-white shadow"
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            />
                          ))}
                          <input
                            type="color"
                            value={it.color || "#1e3a8a"}
                            onChange={(e) =>
                              updateEdits(it.id, { color: e.target.value })
                            }
                            className="h-6 w-8 rounded border border-slate-200 cursor-pointer"
                            title="Custom colour"
                          />
                        </div>
                      </div>

                      {(it.removeBg || it.color) && (
                        <button
                          type="button"
                          onClick={() =>
                            updateEdits(it.id, { removeBg: false, color: "" })
                          }
                          className="text-[10.5px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Revert to original upload
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
