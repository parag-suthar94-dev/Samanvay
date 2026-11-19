/**
 * Browser-side image tools for signatures & stamps:
 *  - background removal (flood-style keying of the dominant border colour)
 *  - recolouring (tint all ink pixels to one colour, keeping soft edges)
 * Everything runs on a <canvas>; output is a transparent PNG data URL.
 */

export interface SignImageOptions {
  removeBg: boolean;
  /** 0–100: how far from the background colour a pixel may be and still be removed. */
  tolerance: number;
  /** Hex colour to tint the ink, or null/"" to keep original colours. */
  color: string | null;
}

export interface ProcessedSignImage {
  url: string;
  width: number;
  height: number;
}

const MAX_DIM = 1400;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image failed to load"));
    img.src = src;
  });
}

/** Reads the intrinsic pixel dimensions of any browser-loadable image URL / data URL. */
export async function measureImageSize(
  src: string
): Promise<{ width: number; height: number }> {
  const img = await loadImage(src);
  return {
    width: Math.max(1, img.naturalWidth || img.width || 1),
    height: Math.max(1, img.naturalHeight || img.height || 1),
  };
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

async function toCanvas(src: string) {
  const img = await loadImage(src);
  const ratio = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * ratio));
  const h = Math.max(1, Math.round(img.naturalHeight * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas not supported");
  ctx.drawImage(img, 0, 0, w, h);
  return { canvas, ctx, w, h };
}

/** Median colour + opacity of the outer border pixels. */
function sampleBorder(data: Uint8ClampedArray, w: number, h: number) {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  let opaque = 0;
  let total = 0;
  const push = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    total++;
    if (data[i + 3] > 200) {
      opaque++;
      rs.push(data[i]);
      gs.push(data[i + 1]);
      bs.push(data[i + 2]);
    }
  };
  const stepX = Math.max(1, Math.floor(w / 120));
  const stepY = Math.max(1, Math.floor(h / 120));
  for (let x = 0; x < w; x += stepX) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y += stepY) {
    push(0, y);
    push(w - 1, y);
  }
  const med = (a: number[]) => {
    if (!a.length) return 255;
    const s = [...a].sort((p, q) => p - q);
    return s[Math.floor(s.length / 2)];
  };
  const bg: [number, number, number] = [med(rs), med(gs), med(bs)];
  // How uniform is the border around the median?
  let near = 0;
  for (let k = 0; k < rs.length; k++) {
    const d =
      Math.abs(rs[k] - bg[0]) + Math.abs(gs[k] - bg[1]) + Math.abs(bs[k] - bg[2]);
    if (d < 60) near++;
  }
  return {
    bg,
    opaqueRatio: total ? opaque / total : 0,
    uniformRatio: rs.length ? near / rs.length : 0,
  };
}

/** True when the image has a solid (non-transparent) background worth removing. */
export async function detectSolidBackground(src: string): Promise<boolean> {
  try {
    const { ctx, w, h } = await toCanvas(src);
    const { data } = ctx.getImageData(0, 0, w, h);
    const s = sampleBorder(data, w, h);
    return s.opaqueRatio > 0.9 && s.uniformRatio > 0.7;
  } catch {
    return false;
  }
}

export async function processSignImageDetailed(
  src: string,
  opts: SignImageOptions
): Promise<ProcessedSignImage> {
  const { canvas, ctx, w, h } = await toCanvas(src);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  if (opts.removeBg) {
    const { bg } = sampleBorder(d, w, h);
    const tol = Math.max(1, Math.min(100, opts.tolerance)) / 100;
    const hard = 441 * tol * 0.55; // fully transparent within this distance
    const soft = hard + 60; // feathered edge zone
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const dr = d[i] - bg[0];
      const dg = d[i + 1] - bg[1];
      const db = d[i + 2] - bg[2];
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist <= hard) {
        d[i + 3] = 0;
      } else if (dist < soft) {
        d[i + 3] = Math.round(d[i + 3] * ((dist - hard) / (soft - hard)));
      }
    }
  }

  const rgb = opts.color ? hexToRgb(opts.color) : null;
  if (rgb) {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      // Darker original pixels = stronger ink; keeps pen pressure / anti-aliasing.
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const ink = opts.removeBg ? 1 : Math.min(1, Math.max(0, (255 - lum) / 200));
      d[i] = rgb[0];
      d[i + 1] = rgb[1];
      d[i + 2] = rgb[2];
      d[i + 3] = Math.round(d[i + 3] * (opts.removeBg ? 1 : ink));
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // When removing background (or if transparent padding exists), trim empty outer margins
  // so the resulting width:height ratio matches the actual stamp / signature ink bounds.
  if (opts.removeBg) {
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (d[rowOff + x * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX >= minX && maxY >= minY) {
      const pad = 3;
      const sx = Math.max(0, minX - pad);
      const sy = Math.max(0, minY - pad);
      const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
      const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);
      if (sw > 0 && sh > 0 && (sw < w || sh < h)) {
        const cropped = document.createElement("canvas");
        cropped.width = sw;
        cropped.height = sh;
        const cctx = cropped.getContext("2d");
        if (cctx) {
          cctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
          return {
            url: cropped.toDataURL("image/png"),
            width: sw,
            height: sh,
          };
        }
      }
    }
  }

  return {
    url: canvas.toDataURL("image/png"),
    width: w,
    height: h,
  };
}

export async function processSignImage(
  src: string,
  opts: SignImageOptions
): Promise<string> {
  const res = await processSignImageDetailed(src, opts);
  return res.url;
}
