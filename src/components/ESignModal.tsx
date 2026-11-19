"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  Eraser,
  ImagePlus,
  Loader2,
  PenTool,
  ShieldCheck,
  Type,
  X,
} from "lucide-react";
import {
  detectSolidBackground,
  processSignImageDetailed,
} from "@/lib/image-tools";

interface Props {
  open: boolean;
  docId: string;
  docTitle: string;
  acceptanceLabel?: string | null;
  defaultSignerName?: string;
  onClose: () => void;
  onSubmitSignature?: (payload: {
    signatureDataUrl: string;
    signerName: string;
  }) => Promise<{
    eSignedByName: string;
    eSignedByRole: string;
    eSignedAt: string;
    fileDataUrl: string;
  }>;
  onSigned: (result: {
    eSignedByName: string;
    eSignedByRole: string;
    eSignedAt: string;
    fileDataUrl: string;
  }) => void;
}

const INK_COLORS = [
  { hex: "#0f172a", label: "Classic Black" },
  { hex: "#1e3a8a", label: "Official Navy" },
  { hex: "#1d4ed8", label: "Royal Blue" },
];

const CURSIVE_STYLES = [
  {
    id: "script",
    label: "Executive Script",
    font: "italic 600 44px 'Brush Script MT', 'Segoe Script', 'Apple Chancery', cursive",
  },
  {
    id: "serif",
    label: "Formal Italic",
    font: "italic 700 38px 'Snell Roundhand', 'Zapfino', 'Georgia', serif",
  },
  {
    id: "modern",
    label: "Clean Slant",
    font: "italic 600 36px ' Bradley Hand', 'Comic Sans MS', cursive",
  },
];

function cropCanvasToPng(source: HTMLCanvasElement): string | null {
  const ctx = source.getContext("2d");
  if (!ctx) return null;
  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const pad = 8;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const octx = out.getContext("2d");
  if (!octx) return source.toDataURL("image/png");
  octx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toDataURL("image/png");
}

function renderTypedSignaturePng(
  text: string,
  fontSpec: string,
  color: string
): string | null {
  const clean = text.trim();
  if (!clean) return null;
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 160;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.font = fontSpec;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(clean, 24, c.height / 2);
  return cropCanvasToPng(c) || c.toDataURL("image/png");
}

export default function ESignModal({
  open,
  docId,
  docTitle,
  acceptanceLabel,
  defaultSignerName = "",
  onClose,
  onSubmitSignature,
  onSigned,
}: Props) {
  const [mode, setMode] = useState<"DRAW" | "TYPE" | "UPLOAD">("DRAW");
  const [inkColor, setInkColor] = useState<string>("#1e3a8a");
  const [signerName, setSignerName] = useState<string>(defaultSignerName);
  const [typedSigText, setTypedSigText] = useState<string>(defaultSignerName);
  const [cursiveIdx, setCursiveIdx] = useState<number>(0);
  const [uploadedSigUrl, setUploadedSigUrl] = useState<string | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (open) {
      setSignerName(defaultSignerName);
      setTypedSigText(defaultSignerName);
      setAgreed(false);
      setError(null);
      setHasDrawn(false);
    }
  }, [open, defaultSignerName, docId]);

  useEffect(() => {
    if (!open || mode !== "DRAW") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, [open, mode]);

  if (!open) return null;

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPtRef.current = pt;
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.4, 0, Math.PI * 2);
      ctx.fill();
      setHasDrawn(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    const prev = lastPtRef.current || pt;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPtRef.current = pt;
    setHasDrawn(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select a PNG or JPG signature image.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError("Signature image must be under 4 MB.");
      return;
    }
    setUploadingImg(true);
    setError(null);
    try {
      const raw = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ""));
        r.onerror = () => reject(new Error("Read failed"));
        r.readAsDataURL(file);
      });
      const hasSolidBg = await detectSolidBackground(raw);
      if (hasSolidBg) {
        const processed = await processSignImageDetailed(raw, {
          removeBg: true,
          tolerance: 32,
          color: null,
        });
        setUploadedSigUrl(processed.url);
      } else {
        setUploadedSigUrl(raw);
      }
    } catch {
      setError("Failed to read signature image.");
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!signerName.trim()) {
      setError("Please enter your full legal name.");
      return;
    }
    if (!agreed) {
      setError("Please confirm the electronic signature consent checkbox.");
      return;
    }

    let signatureDataUrl: string | null = null;
    if (mode === "DRAW") {
      if (!hasDrawn || !canvasRef.current) {
        setError("Please draw your signature in the signature pad.");
        return;
      }
      signatureDataUrl = cropCanvasToPng(canvasRef.current);
      if (!signatureDataUrl) {
        setError("Please draw a clear signature before submitting.");
        return;
      }
    } else if (mode === "TYPE") {
      signatureDataUrl = renderTypedSignaturePng(
        typedSigText || signerName,
        CURSIVE_STYLES[cursiveIdx].font,
        inkColor
      );
      if (!signatureDataUrl) {
        setError("Please type your signature text.");
        return;
      }
    } else {
      if (!uploadedSigUrl) {
        setError("Please upload your signature image.");
        return;
      }
      signatureDataUrl = uploadedSigUrl;
    }

    setSubmitting(true);
    try {
      if (onSubmitSignature) {
        const result = await onSubmitSignature({
          signatureDataUrl,
          signerName: signerName.trim(),
        });
        onSigned(result);
        return;
      }
      const res = await fetch(`/api/documents/${docId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signatureDataUrl,
          signerName: signerName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to apply electronic signature.");
        return;
      }
      onSigned({
        eSignedByName: data.eSignedByName || signerName.trim(),
        eSignedByRole: data.eSignedByRole || "",
        eSignedAt: data.eSignedAt || new Date().toISOString(),
        fileDataUrl: data.fileDataUrl || "",
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while submitting electronic signature."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      data-ro-keep="true"
      className="fixed inset-0 z-[110] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <PenTool className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Electronic Signature & Acceptance
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                {docTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-ro-keep="true"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 px-3.5 py-2.5 text-xs text-indigo-950 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>
            Signing under:{" "}
            <strong>
              {acceptanceLabel || "Accepted & Signed By Recipient"}
            </strong>
          </span>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Signature Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: "DRAW", label: "Draw Sign", Icon: PenTool },
                { id: "TYPE", label: "Type Sign", Icon: Type },
                { id: "UPLOAD", label: "Upload Image", Icon: ImagePlus },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                data-ro-keep="true"
                onClick={() => setMode(id)}
                className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mode === id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-indigo-600" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {(mode === "DRAW" || mode === "TYPE") && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600">
                Signature Ink Color:
              </span>
              <div className="flex items-center gap-1.5">
                {INK_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setInkColor(c.hex)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                      inkColor === c.hex
                        ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "DRAW" && (
            <div className="space-y-1.5">
              <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 overflow-hidden">
                <canvas
                  ref={canvasRef}
                  width={560}
                  height={165}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-36 touch-none cursor-crosshair block"
                />
                {!hasDrawn && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 font-medium">
                    Draw your signature here using mouse, trackpad, or touch
                  </div>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={clearCanvas}
                  className="text-xs font-semibold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Clear Pad</span>
                </button>
              </div>
            </div>
          )}

          {mode === "TYPE" && (
            <div className="space-y-2.5">
              <input
                type="text"
                data-ro-keep="true"
                value={typedSigText}
                onChange={(e) => setTypedSigText(e.target.value)}
                placeholder="Type your signature..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-1 gap-2">
                {CURSIVE_STYLES.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setCursiveIdx(idx)}
                    className={`p-3 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                      cursiveIdx === idx
                        ? "border-indigo-500 bg-indigo-50/50"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <span
                      style={{
                        font: st.font,
                        fontSize: "26px",
                        color: inkColor,
                      }}
                      className="truncate pr-2"
                    >
                      {typedSigText || signerName || "Your Signature"}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                      {st.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "UPLOAD" && (
            <div className="space-y-2.5">
              <label
                data-ro-keep="true"
                className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 hover:bg-slate-100/60 p-5 cursor-pointer"
              >
                {uploadingImg ? (
                  <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                ) : (
                  <ImagePlus className="w-6 h-6 text-indigo-600" />
                )}
                <span className="text-xs font-semibold text-slate-700">
                  {uploadingImg
                    ? "Removing background & preparing signature..."
                    : "Click to upload signature image (PNG / JPG — white background auto-removed)"}
                </span>
                <input
                  type="file"
                  data-ro-keep="true"
                  accept="image/*"
                  onChange={handleUploadFile}
                  className="hidden"
                />
              </label>

              {uploadedSigUrl && (
                <div className="rounded-xl border border-slate-200 p-3 bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] bg-[length:12px_12px] flex items-center justify-center h-24">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={uploadedSigUrl}
                    alt="Uploaded Signature Preview"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Signer Full Name *
            </label>
            <input
              type="text"
              required
              data-ro-keep="true"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Enter your full name"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <label
            data-ro-keep="true"
            className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer"
          >
            <input
              type="checkbox"
              data-ro-keep="true"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-emerald-600"
            />
            <span className="text-[11px] text-slate-700 leading-relaxed">
              I confirm that I have reviewed this document and voluntarily affix
              my binding electronic signature under{" "}
              <strong>
                {acceptanceLabel || "Accepted & Signed By Recipient"}
              </strong>
              .
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              data-ro-keep="true"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-ro-keep="true"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {submitting ? "Applying E-Signature..." : "Sign & Submit Document"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
