"use client";

import React from "react";
import { RotateCcw, Stamp } from "lucide-react";
import SignAssetLibrary from "@/components/SignAssetLibrary";
import {
  DEFAULT_SIGNATURE_PLACEMENT,
  DEFAULT_STAMP_PLACEMENT,
  fitPlacementToRatio,
  getAssetRatio,
  normalizePlacement,
  type AssetPlacement,
  type SignAsset,
} from "@/lib/document-studio";
import {
  resolveInvoiceSignPlacements,
  type InvoiceStyleConfig,
} from "@/lib/invoice-studio";

export interface InvoiceSignStampControlsProps {
  signatoryName: string;
  signatoryDesignation: string;
  signatureUrl: string | null;
  stampUrl: string | null;
  style: InvoiceStyleConfig;
  disabled?: boolean;
  onSignatoryNameChange: (val: string) => void;
  onSignatoryDesignationChange: (val: string) => void;
  onSignatureUrlChange: (url: string | null) => void;
  onStampUrlChange: (url: string | null) => void;
  onStyleChange: (next: InvoiceStyleConfig) => void;
  onError?: (msg: string) => void;
}

export default function InvoiceSignStampControls({
  signatoryName,
  signatoryDesignation,
  signatureUrl,
  stampUrl,
  style,
  disabled = false,
  onSignatoryNameChange,
  onSignatoryDesignationChange,
  onSignatureUrlChange,
  onStampUrlChange,
  onStyleChange,
  onError,
}: InvoiceSignStampControlsProps) {
  const reportError = (msg: string) => {
    onError?.(msg);
  };

  const sigLib: SignAsset[] =
    Array.isArray(style.signatureLibrary) && style.signatureLibrary.length > 0
      ? style.signatureLibrary
      : signatureUrl
      ? [
          {
            id: "legacy-signature",
            label: "Current Signature",
            url: signatureUrl,
            placement: normalizePlacement(
              style.signaturePlacement,
              DEFAULT_SIGNATURE_PLACEMENT
            ),
          },
        ]
      : [];

  const stampLib: SignAsset[] =
    Array.isArray(style.stampLibrary) && style.stampLibrary.length > 0
      ? style.stampLibrary
      : stampUrl
      ? [
          {
            id: "legacy-stamp",
            label: "Current Stamp",
            url: stampUrl,
            placement: normalizePlacement(
              style.stampPlacement,
              DEFAULT_STAMP_PLACEMENT
            ),
          },
        ]
      : [];

  const effectiveStyle: InvoiceStyleConfig = {
    ...style,
    signatureLibrary: sigLib,
    activeSignatureId:
      sigLib.find((x) => x.id === style.activeSignatureId)?.id ||
      sigLib[0]?.id ||
      null,
    stampLibrary: stampLib,
    activeStampId:
      stampLib.find((x) => x.id === style.activeStampId)?.id ||
      stampLib[0]?.id ||
      null,
  };

  const resolved = resolveInvoiceSignPlacements(effectiveStyle);
  const signatureSpacePx =
    typeof style.signatureSpacePx === "number" &&
    Number.isFinite(style.signatureSpacePx)
      ? Math.max(24, Math.min(140, Math.round(style.signatureSpacePx)))
      : 60;

  const updatePlacement = (
    which: "signature" | "stamp",
    nextPl: AssetPlacement
  ) => {
    const isSig = which === "signature";
    const fallback = isSig
      ? DEFAULT_SIGNATURE_PLACEMENT
      : DEFAULT_STAMP_PLACEMENT;
    const clean = normalizePlacement(nextPl, fallback);
    const lib = isSig ? sigLib : stampLib;
    const activeId = isSig
      ? effectiveStyle.activeSignatureId
      : effectiveStyle.activeStampId;
    const targetId =
      lib.find((a) => a.id === activeId)?.id || lib[0]?.id || null;
    const nextLib = targetId
      ? lib.map((item) =>
          item.id === targetId ? { ...item, placement: clean } : item
        )
      : lib;

    onStyleChange({
      ...style,
      ...(isSig
        ? {
            signatureLibrary: nextLib,
            activeSignatureId: targetId,
            signaturePlacement: clean,
          }
        : {
            stampLibrary: nextLib,
            activeStampId: targetId,
            stampPlacement: clean,
          }),
    });
  };

  const handleResetActivePositions = () => {
    const sigReset = fitPlacementToRatio(
      { ...DEFAULT_SIGNATURE_PLACEMENT },
      resolved.signatureRatio
    );
    const stampReset = fitPlacementToRatio(
      { ...DEFAULT_STAMP_PLACEMENT },
      resolved.stampRatio
    );

    const sigTargetId = effectiveStyle.activeSignatureId;
    const stampTargetId = effectiveStyle.activeStampId;

    onStyleChange({
      ...style,
      signatureLibrary: sigTargetId
        ? sigLib.map((item) =>
            item.id === sigTargetId ? { ...item, placement: sigReset } : item
          )
        : sigLib,
      stampLibrary: stampTargetId
        ? stampLib.map((item) =>
            item.id === stampTargetId
              ? { ...item, placement: stampReset }
              : item
          )
        : stampLib,
      signaturePlacement: sigReset,
      stampPlacement: stampReset,
      signatureSpacePx: 60,
    });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2.5">
        <Stamp className="w-4 h-4 text-indigo-600 shrink-0" />
        <h3 className="text-sm font-bold text-slate-900 flex-1">
          Authorized Signatory &amp; Digital Stamp
        </h3>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
          <input
            type="checkbox"
            disabled={disabled}
            checked={style.showSignatory !== false}
            onChange={(e) =>
              onStyleChange({
                ...style,
                showSignatory: e.target.checked,
              })
            }
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>{style.showSignatory !== false ? "Shown" : "Hidden"}</span>
        </label>
      </div>

      {style.showSignatory === false ? (
        <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          The Authorized Signatory block (For Company line, signature, stamp,
          name &amp; designation) is hidden on this invoice. Tick{" "}
          <strong>Shown</strong> to bring it back.
        </p>
      ) : (
        <>
          {/* Visibility Checkboxes */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={style.showForCompanyLine !== false}
                onChange={(e) =>
                  onStyleChange({
                    ...style,
                    showForCompanyLine: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>&ldquo;For Company,&rdquo; Line</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={style.showSignatureImage !== false}
                onChange={(e) =>
                  onStyleChange({
                    ...style,
                    showSignatureImage: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Digital Signature</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={style.showStampImage !== false}
                onChange={(e) =>
                  onStyleChange({
                    ...style,
                    showStampImage: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Official Seal / Stamp</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={style.showSignatoryName !== false}
                onChange={(e) =>
                  onStyleChange({
                    ...style,
                    showSignatoryName: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Signatory Name</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={style.showSignatoryDesignation !== false}
                onChange={(e) =>
                  onStyleChange({
                    ...style,
                    showSignatoryDesignation: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Designation</span>
            </label>
          </div>

          {/* Signatory Name & Designation Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Signatory Name
              </label>
              <input
                type="text"
                disabled={disabled}
                value={signatoryName}
                onChange={(e) => onSignatoryNameChange(e.target.value)}
                placeholder="Authorized Signatory"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Signatory Designation
              </label>
              <input
                type="text"
                disabled={disabled}
                value={signatoryDesignation}
                onChange={(e) => onSignatoryDesignationChange(e.target.value)}
                placeholder="e.g. Director / Accounts Head"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* Signature & Stamp Libraries */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
            <SignAssetLibrary
              title="Signature Library"
              kind="signature"
              items={sigLib}
              activeId={effectiveStyle.activeSignatureId ?? null}
              disabled={disabled}
              onError={reportError}
              onChange={(items, activeId) => {
                const activeItem =
                  items.find((x) => x.id === activeId) || items[0] || null;
                const nextPlacement = activeItem?.placement
                  ? fitPlacementToRatio(
                      normalizePlacement(
                        activeItem.placement,
                        DEFAULT_SIGNATURE_PLACEMENT
                      ),
                      getAssetRatio(activeItem)
                    )
                  : style.signaturePlacement || {
                      ...DEFAULT_SIGNATURE_PLACEMENT,
                    };
                onStyleChange({
                  ...style,
                  signatureLibrary: items,
                  activeSignatureId: activeItem?.id || null,
                  signaturePlacement: nextPlacement,
                  showSignatureImage: activeItem
                    ? true
                    : style.showSignatureImage,
                });
                onSignatureUrlChange(activeItem?.url || null);
              }}
            />
            <SignAssetLibrary
              title="Stamp / Seal Library"
              kind="stamp"
              items={stampLib}
              activeId={effectiveStyle.activeStampId ?? null}
              disabled={disabled}
              onError={reportError}
              onChange={(items, activeId) => {
                const activeItem =
                  items.find((x) => x.id === activeId) || items[0] || null;
                const nextPlacement = activeItem?.placement
                  ? fitPlacementToRatio(
                      normalizePlacement(
                        activeItem.placement,
                        DEFAULT_STAMP_PLACEMENT
                      ),
                      getAssetRatio(activeItem)
                    )
                  : style.stampPlacement || { ...DEFAULT_STAMP_PLACEMENT };
                onStyleChange({
                  ...style,
                  stampLibrary: items,
                  activeStampId: activeItem?.id || null,
                  stampPlacement: nextPlacement,
                  showStampImage: activeItem ? true : style.showStampImage,
                });
                onStampUrlChange(activeItem?.url || null);
              }}
            />
          </div>

          {/* Signature & Stamp Position / Size */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-indigo-950">
                  Signature &amp; Stamp Position / Size
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Fine-tune X, Y, Width, Height &amp; Rotate° for the active
                  signature and stamp inside the signatory area.
                </p>
              </div>
              {!disabled && (
                <button
                  type="button"
                  onClick={handleResetActivePositions}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  <span>Reset Active Positions</span>
                </button>
              )}
            </div>

            {(
              [
                {
                  which: "signature" as const,
                  label: "Signature",
                  lib: sigLib,
                  activeId: effectiveStyle.activeSignatureId ?? null,
                  activeAsset: resolved.signatureAsset,
                  realRatio: resolved.signatureRatio,
                  pl: resolved.signaturePlacement,
                },
                {
                  which: "stamp" as const,
                  label: "Stamp",
                  lib: stampLib,
                  activeId: effectiveStyle.activeStampId ?? null,
                  activeAsset: resolved.stampAsset,
                  realRatio: resolved.stampRatio,
                  pl: resolved.stampPlacement,
                },
              ] as const
            ).map(({ which, label, lib, activeId, activeAsset, realRatio, pl }) => {
              const upd = (patch: Partial<AssetPlacement>) =>
                updatePlacement(which, { ...pl, ...patch });
              return (
                <div
                  key={which}
                  className="rounded-lg bg-white/80 border border-indigo-100/80 p-2 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-bold text-indigo-950">
                      {label}:{" "}
                      <span className="text-indigo-700">
                        {activeAsset?.label || "Default"}
                      </span>
                    </span>
                    {lib.length > 1 && (
                      <select
                        disabled={disabled}
                        value={activeAsset?.id || activeId || lib[0]?.id || ""}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const picked =
                            lib.find((x) => x.id === nextId) || null;
                          if (!picked) return;
                          const fallback =
                            which === "signature"
                              ? DEFAULT_SIGNATURE_PLACEMENT
                              : DEFAULT_STAMP_PLACEMENT;
                          const nextPl = fitPlacementToRatio(
                            normalizePlacement(picked.placement, fallback),
                            getAssetRatio(picked)
                          );
                          if (which === "signature") {
                            onStyleChange({
                              ...style,
                              signatureLibrary: lib,
                              activeSignatureId: picked.id,
                              signaturePlacement: nextPl,
                              showSignatureImage: true,
                            });
                            onSignatureUrlChange(picked.url);
                          } else {
                            onStyleChange({
                              ...style,
                              stampLibrary: lib,
                              activeStampId: picked.id,
                              stampPlacement: nextPl,
                              showStampImage: true,
                            });
                            onStampUrlChange(picked.url);
                          }
                        }}
                        className="h-7 rounded-md border border-indigo-200 bg-white px-2 text-[10.5px] font-semibold text-indigo-900 whitespace-nowrap shrink-0"
                      >
                        {lib.map((it) => (
                          <option key={it.id} value={it.id}>
                            Switch {label}: {it.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="grid grid-cols-6 gap-1.5 items-end text-[10.5px]">
                    {(["x", "y", "w", "h"] as const).map((f) => (
                      <label key={f} className="col-span-3 sm:col-span-1">
                        <span className="block text-slate-500 uppercase">
                          {f === "w" ? "Width" : f === "h" ? "Height" : f}
                        </span>
                        <input
                          type="number"
                          disabled={disabled}
                          value={pl[f]}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (!Number.isFinite(v)) return;
                            if (pl.keepAspect && (f === "w" || f === "h")) {
                              const ratio =
                                realRatio || pl.w / Math.max(1, pl.h);
                              upd(
                                f === "w"
                                  ? {
                                      w: v,
                                      h: Math.max(12, Math.round(v / ratio)),
                                    }
                                  : {
                                      h: v,
                                      w: Math.max(16, Math.round(v * ratio)),
                                    }
                              );
                            } else {
                              upd({ [f]: v });
                            }
                          }}
                          className="w-full rounded-md border border-slate-200 px-1.5 py-1 bg-white text-slate-900"
                        />
                      </label>
                    ))}
                    <label className="col-span-3 sm:col-span-1">
                      <span className="block text-slate-500 uppercase">
                        Rotate °
                      </span>
                      <input
                        type="number"
                        min={-180}
                        max={180}
                        disabled={disabled}
                        value={pl.rotation || 0}
                        onChange={(e) => {
                          let r = Math.round(Number(e.target.value) || 0) % 360;
                          if (r > 180) r -= 360;
                          if (r <= -180) r += 360;
                          upd({ rotation: r });
                        }}
                        className="w-full rounded-md border border-slate-200 px-1.5 py-1 bg-white text-slate-900"
                      />
                    </label>
                    <label className="col-span-3 sm:col-span-1 inline-flex items-center gap-1 cursor-pointer self-center whitespace-nowrap">
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={pl.keepAspect}
                        onChange={(e) => {
                          if (e.target.checked && realRatio) {
                            upd(
                              fitPlacementToRatio(
                                { ...pl, keepAspect: true },
                                realRatio
                              )
                            );
                          } else {
                            upd({ keepAspect: e.target.checked });
                          }
                        }}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Keep shape</span>
                    </label>
                  </div>
                </div>
              );
            })}

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                Space reserved for signature area ({signatureSpacePx}px)
              </label>
              <input
                type="range"
                min={24}
                max={140}
                disabled={disabled}
                value={signatureSpacePx}
                onChange={(e) =>
                  onStyleChange({
                    ...style,
                    signatureSpacePx: Number(e.target.value),
                  })
                }
                className="w-full accent-indigo-600"
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
