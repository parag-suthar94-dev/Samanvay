import type { ESignSlotRect } from "@/lib/pdf-esign-stamper";

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;
const A4_CSS_W = (210 / 25.4) * 96; // ~793.70 px
const A4_CSS_H = (297 / 25.4) * 96; // ~1122.52 px

export function ensurePdfFileName(
  rawName?: string | null,
  fallbackTitle?: string | null
): string {
  const baseSource = (rawName || fallbackTitle || "document")
    .trim()
    .replace(/\.(pdf|html?|png|jpe?g|webp|gif|bmp|svg|docx?|rtf|txt)$/i, "");
  const clean = baseSource
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return `${clean || "document"}.pdf`;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const pdfName = ensurePdfFileName(fileName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = pdfName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return new Uint8Array(0);
  const meta = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  if (meta.includes(";base64")) {
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  return new TextEncoder().encode(decodeURIComponent(body));
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

/**
 * Encodes an array of A4 JPEG page bitmaps into a standards-compliant
 * multi-page ISO A4 `%PDF-1.4` binary (`Uint8Array`).
 */
export function encodeJpegPagesToA4Pdf(
  pages: Array<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number }>
): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0]; // index 0 reserved for free object 0

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    offset += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.length;
  };

  // PDF 1.4 header + binary comment marker
  pushBytes(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3,
      0xcf, 0xd3, 0x0a,
    ])
  );

  const pageCount = Math.max(1, pages.length);
  // Obj 1: Catalog, Obj 2: Pages
  // Per page i: pageObj = 3 + i*3, contentObj = 4 + i*3, imgObj = 5 + i*3
  const totalObjs = 2 + pageCount * 3;
  for (let i = 0; i <= totalObjs; i++) offsets[i] = 0;

  // 1 0 obj (Catalog)
  offsets[1] = offset;
  pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // 2 0 obj (Pages)
  const kidsRefs = Array.from(
    { length: pageCount },
    (_, i) => `${3 + i * 3} 0 R`
  ).join(" ");
  offsets[2] = offset;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${kidsRefs}] /Count ${pageCount} >>\nendobj\n`
  );

  for (let i = 0; i < pageCount; i++) {
    const p = pages[i];
    const pageObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const imgObj = 5 + i * 3;

    offsets[pageObj] = offset;
    pushStr(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH_PT} ${A4_HEIGHT_PT}] /Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );

    const streamText = `q\n${A4_WIDTH_PT} 0 0 ${A4_HEIGHT_PT} 0 0 cm\n/Im0 Do\nQ\n`;
    const streamBytes = enc.encode(streamText);
    offsets[contentObj] = offset;
    pushStr(`${contentObj} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr("\nendstream\nendobj\n");

    offsets[imgObj] = offset;
    pushStr(
      `${imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr("\nendstream\nendobj\n");
  }

  const xrefOffset = offset;
  const pad10 = (n: number) => String(n).padStart(10, "0");
  let xref = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= totalObjs; id++) {
    xref += `${pad10(offsets[id])} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  pushStr(xref);

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/* ============================================================================
   TAINT-FREE COMPUTED-STYLE DOM-TO-CANVAS PAINTER
   ============================================================================ */

function isTransparentColor(c?: string | null): boolean {
  if (!c) return true;
  const s = c.trim().toLowerCase();
  return (
    s === "transparent" ||
    s === "rgba(0, 0, 0, 0)" ||
    s === "rgba(0,0,0,0)" ||
    s === "none"
  );
}

function parsePx(val?: string | null): number {
  if (!val) return 0;
  const n = parseFloat(val);
  return Number.isFinite(n) ? n : 0;
}

function buildRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: [number, number, number, number]
) {
  const maxR = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = radii.map((r) => Math.max(0, Math.min(maxR, r)));
  ctx.beginPath();
  if (tl === 0 && tr === 0 && br === 0 && bl === 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  if (br > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  if (tl > 0) ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

function tryCreateLinearGradient(
  ctx: CanvasRenderingContext2D,
  bgImage: string,
  x: number,
  y: number,
  w: number,
  h: number
): CanvasGradient | null {
  const idx = bgImage.indexOf("linear-gradient(");
  if (idx === -1) return null;
  let depth = 0;
  let inner = "";
  for (let i = idx + "linear-gradient(".length; i < bgImage.length; i++) {
    const ch = bgImage[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      if (depth === 0) {
        inner = bgImage.slice(idx + "linear-gradient(".length, i);
        break;
      }
      depth--;
    }
  }
  if (!inner) return null;

  // Split top-level comma arguments
  const parts: string[] = [];
  let cur = "";
  depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  if (parts.length < 2) return null;

  let angleDeg = 180; // CSS default: to bottom
  let stopStartIdx = 0;
  const first = parts[0].toLowerCase();
  if (first.endsWith("deg")) {
    angleDeg = parseFloat(first) || 180;
    stopStartIdx = 1;
  } else if (first.startsWith("to ")) {
    stopStartIdx = 1;
    if (first === "to right") angleDeg = 90;
    else if (first === "to left") angleDeg = 270;
    else if (first === "to top") angleDeg = 0;
    else if (first === "to bottom") angleDeg = 180;
    else if (first.includes("right") && first.includes("bottom")) angleDeg = 135;
    else if (first.includes("right") && first.includes("top")) angleDeg = 45;
  }

  const stops = parts.slice(stopStartIdx);
  if (stops.length < 2) return null;

  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfDiag = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
  const x0 = cx - Math.cos(rad) * halfDiag;
  const y0 = cy - Math.sin(rad) * halfDiag;
  const x1 = cx + Math.cos(rad) * halfDiag;
  const y1 = cy + Math.sin(rad) * halfDiag;

  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((rawStop, sIdx) => {
    const pctMatch = /\s+(\d+(?:\.\d+)?)%\s*$/.exec(rawStop);
    const colorPart = pctMatch
      ? rawStop.slice(0, pctMatch.index).trim()
      : rawStop.trim();
    const offsetVal = pctMatch
      ? Math.max(0, Math.min(1, parseFloat(pctMatch[1]) / 100))
      : sIdx / (stops.length - 1);
    try {
      grad.addColorStop(offsetVal, colorPart);
    } catch {
      // ignore unsupported color syntax
    }
  });
  return grad;
}

function drawObjectFitImage(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  natW: number,
  natH: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  objectFit: string
) {
  if (natW <= 0 || natH <= 0 || boxW <= 0 || boxH <= 0) return;
  if (objectFit === "contain" || objectFit === "scale-down") {
    const scale =
      objectFit === "scale-down"
        ? Math.min(1, boxW / natW, boxH / natH)
        : Math.min(boxW / natW, boxH / natH);
    const dw = natW * scale;
    const dh = natH * scale;
    const dx = boxX + (boxW - dw) / 2;
    const dy = boxY + (boxH - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  } else if (objectFit === "cover") {
    const scale = Math.max(boxW / natW, boxH / natH);
    const sw = boxW / scale;
    const sh = boxH / scale;
    const sx = (natW - sw) / 2;
    const sy = (natH - sh) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.clip();
    ctx.drawImage(img, sx, sy, sw, sh, boxX, boxY, boxW, boxH);
    ctx.restore();
  } else {
    ctx.drawImage(img, boxX, boxY, boxW, boxH);
  }
}

function toRoman(num: number): string {
  const map: Array<[number, string]> = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let n = Math.max(1, Math.min(3999, num));
  let out = "";
  for (const [v, sym] of map) {
    while (n >= v) {
      out += sym;
      n -= v;
    }
  }
  return out;
}

function formatListMarker(listStyleType: string, idx1Based: number): string {
  switch (listStyleType) {
    case "disc":
      return "•";
    case "circle":
      return "◦";
    case "square":
      return "▪";
    case "decimal":
      return `${idx1Based}.`;
    case "decimal-leading-zero":
      return `${String(idx1Based).padStart(2, "0")}.`;
    case "lower-alpha":
    case "lower-latin":
      return `${String.fromCharCode(97 + ((idx1Based - 1) % 26))}.`;
    case "upper-alpha":
    case "upper-latin":
      return `${String.fromCharCode(65 + ((idx1Based - 1) % 26))}.`;
    case "lower-roman":
      return `${toRoman(idx1Based)}.`;
    case "upper-roman":
      return `${toRoman(idx1Based).toUpperCase()}.`;
    default:
      return "";
  }
}

function applyTextTransform(str: string, transform: string): string {
  if (transform === "uppercase") return str.toUpperCase();
  if (transform === "lowercase") return str.toLowerCase();
  if (transform === "capitalize") {
    return str.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  }
  return str;
}

async function preloadSvgImages(
  root: HTMLElement
): Promise<Map<SVGSVGElement, HTMLImageElement>> {
  const map = new Map<SVGSVGElement, HTMLImageElement>();
  const svgs = Array.from(root.querySelectorAll("svg"));
  await Promise.all(
    svgs.map(async (svg) => {
      try {
        const cs = window.getComputedStyle(svg);
        const rect = svg.getBoundingClientRect();
        const w = Math.max(8, rect.width || parsePx(cs.width) || 16);
        const h = Math.max(8, rect.height || parsePx(cs.height) || 16);
        const clone = svg.cloneNode(true) as SVGSVGElement;
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        clone.setAttribute("width", String(w));
        clone.setAttribute("height", String(h));
        if (!clone.getAttribute("stroke") || clone.getAttribute("stroke") === "currentColor") {
          clone.setAttribute("stroke", cs.stroke !== "none" ? cs.stroke : cs.color);
        }
        if (clone.getAttribute("fill") === "currentColor") {
          clone.setAttribute("fill", cs.color);
        }
        clone.style.color = cs.color;
        const xml = new XMLSerializer().serializeToString(clone);
        const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
        const img = new Image();
        await new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = url;
        });
        if (img.naturalWidth > 0) {
          map.set(svg, img);
        }
      } catch {
        // ignore svg error
      }
    })
  );
  return map;
}

async function preloadBgImages(
  root: HTMLElement
): Promise<Map<string, HTMLImageElement>> {
  const urls = new Set<string>();
  const all = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  for (const el of all) {
    const bg = window.getComputedStyle(el).backgroundImage;
    if (bg && bg.includes("url(")) {
      const m = /url\(["']?([^"')]+)["']?\)/.exec(bg);
      if (m && m[1]) urls.add(m[1]);
    }
  }
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    Array.from(urls).map(async (u) => {
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = u;
        });
        if (img.naturalWidth > 0) map.set(u, img);
      } catch {}
    })
  );
  return map;
}

function drawBorderSide(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  style: string,
  color: string,
  nx: number,
  ny: number
) {
  if (width <= 0 || style === "none" || style === "hidden" || isTransparentColor(color)) {
    return;
  }
  ctx.save();
  ctx.strokeStyle = color;
  if (style === "dashed") {
    ctx.lineWidth = width;
    ctx.setLineDash([Math.max(4, width * 3), Math.max(3, width * 2)]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (style === "dotted") {
    ctx.lineWidth = width;
    ctx.setLineDash([Math.max(1.5, width), Math.max(2, width * 1.5)]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (style === "double" && width >= 2.5) {
    const lineW = Math.max(1, width / 3);
    const shift = width / 3;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(x1 - nx * shift, y1 - ny * shift);
    ctx.lineTo(x2 - nx * shift, y2 - ny * shift);
    ctx.moveTo(x1 + nx * shift, y1 + ny * shift);
    ctx.lineTo(x2 + nx * shift, y2 + ny * shift);
    ctx.stroke();
  } else {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTextNodeTokens(
  ctx: CanvasRenderingContext2D,
  textNode: Text,
  parentCs: CSSStyleDeclaration,
  pageOriginX: number,
  pageOriginY: number
) {
  const raw = textNode.nodeValue || "";
  if (!raw.trim()) return;

  const fontStyle = parentCs.fontStyle || "normal";
  const fontVariant = parentCs.fontVariant === "small-caps" ? "small-caps" : "normal";
  const fontWeight = parentCs.fontWeight || "400";
  const fontSizePx = parsePx(parentCs.fontSize) || 13;
  const fontFamily = parentCs.fontFamily || "sans-serif";
  const color = parentCs.color || "#0f172a";
  const textTransform = parentCs.textTransform || "none";
  const textAlign = parentCs.textAlign || "start";
  const decoLine =
    parentCs.textDecorationLine || parentCs.textDecoration || "none";
  const decoColor = parentCs.textDecorationColor || color;

  ctx.save();
  ctx.font = `${fontStyle} ${fontVariant} ${fontWeight} ${fontSizePx}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";

  const range = document.createRange();
  const isJustify = textAlign === "justify";

  // Match contiguous non-whitespace tokens; group adjacent tokens on the same visual line
  // when not justified so kerning/ligatures across spaces stay smooth.
  const wordRe = /\S+/g;
  interface WordSpan {
    start: number;
    end: number;
    rect: DOMRect;
  }
  const words: WordSpan[] = [];
  let m: RegExpExecArray | null;
  while ((m = wordRe.exec(raw)) !== null) {
    try {
      range.setStart(textNode, m.index);
      range.setEnd(textNode, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        words.push({ start: m.index, end: m.index + m[0].length, rect: r });
      }
    } catch {
      // ignore range error
    }
  }

  const drawRun = (text: string, rx: number, ry: number, rw: number, rh: number) => {
    const finalStr = applyTextTransform(text, textTransform);
    // Approximate alphabetic baseline inside inline box: top + ~0.80 * height
    const baselineY = ry + rh * 0.79;
    ctx.fillText(finalStr, rx, baselineY);

    if (decoLine.includes("underline")) {
      ctx.save();
      ctx.strokeStyle = decoColor;
      ctx.lineWidth = Math.max(1, fontSizePx * 0.065);
      const uy = baselineY + Math.max(1.5, fontSizePx * 0.12);
      ctx.beginPath();
      ctx.moveTo(rx, uy);
      ctx.lineTo(rx + rw, uy);
      ctx.stroke();
      ctx.restore();
    }
    if (decoLine.includes("line-through")) {
      ctx.save();
      ctx.strokeStyle = decoColor;
      ctx.lineWidth = Math.max(1, fontSizePx * 0.065);
      const sy = ry + rh * 0.53;
      ctx.beginPath();
      ctx.moveTo(rx, sy);
      ctx.lineTo(rx + rw, sy);
      ctx.stroke();
      ctx.restore();
    }
  };

  if (isJustify) {
    for (const w of words) {
      drawRun(
        raw.slice(w.start, w.end),
        w.rect.left - pageOriginX,
        w.rect.top - pageOriginY,
        w.rect.width,
        w.rect.height
      );
    }
  } else {
    let i = 0;
    while (i < words.length) {
      const first = words[i];
      let last = first;
      let j = i + 1;
      while (
        j < words.length &&
        Math.abs(words[j].rect.top - first.rect.top) < 2.5 &&
        words[j].rect.left >= last.rect.left
      ) {
        last = words[j];
        j++;
      }
      const sliceStr = raw.slice(first.start, last.end).replace(/\s+/g, " ");
      const rx = first.rect.left - pageOriginX;
      const ry = first.rect.top - pageOriginY;
      const rw = last.rect.right - first.rect.left;
      const rh = Math.max(first.rect.height, last.rect.height);
      drawRun(sliceStr, rx, ry, rw, rh);
      i = j;
    }
  }

  ctx.restore();
}

function paintElementRecursive(
  ctx: CanvasRenderingContext2D,
  el: Element,
  pageOriginX: number,
  pageOriginY: number,
  svgMap: Map<SVGSVGElement, HTMLImageElement>,
  bgMap: Map<string, HTMLImageElement>,
  insideTransformedSubtree: boolean
) {
  if (!(el instanceof HTMLElement) && !(el instanceof SVGSVGElement)) return;
  if (
    el.classList.contains("no-print") ||
    el.hasAttribute("data-sign-handle")
  ) {
    return;
  }

  const cs = window.getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return;
  const opacity = parseFloat(cs.opacity || "1");
  if (opacity <= 0) return;

  // Pure SVG icons: render preloaded vector image directly
  if (el instanceof SVGSVGElement) {
    const svgImg = svgMap.get(el);
    if (svgImg) {
      const r = el.getBoundingClientRect();
      ctx.save();
      ctx.globalAlpha *= opacity;
      ctx.drawImage(
        svgImg,
        r.left - pageOriginX,
        r.top - pageOriginY,
        r.width,
        r.height
      );
      ctx.restore();
    }
    return;
  }

  // Determine local unrotated box vs CSS transform
  const hasTransform =
    !insideTransformedSubtree &&
    cs.transform &&
    cs.transform !== "none" &&
    cs.transform.startsWith("matrix(");

  ctx.save();
  ctx.globalAlpha *= opacity;

  let x: number;
  let y: number;
  let w: number;
  let h: number;
  let childOriginX = pageOriginX;
  let childOriginY = pageOriginY;
  let savedInlineTransform: string | null = null;

  if (hasTransform) {
    // Compute untransformed center/origin from offsetParent geometry + matrix
    const matMatch =
      /matrix\(\s*([-\d.e]+),\s*([-\d.e]+),\s*([-\d.e]+),\s*([-\d.e]+),\s*([-\d.e]+),\s*([-\d.e]+)\s*\)/.exec(
        cs.transform
      );
    const r = el.getBoundingClientRect();
    const cx = r.left - pageOriginX + r.width / 2;
    const cy = r.top - pageOriginY + r.height / 2;

    if (matMatch) {
      const a = parseFloat(matMatch[1]);
      const b = parseFloat(matMatch[2]);
      const c = parseFloat(matMatch[3]);
      const d = parseFloat(matMatch[4]);
      savedInlineTransform = el.style.transform;
      el.style.transform = "none";
      const unrotRect = el.getBoundingClientRect();
      w = unrotRect.width || el.offsetWidth;
      h = unrotRect.height || el.offsetHeight;
      ctx.translate(cx, cy);
      ctx.transform(a, b, c, d, 0, 0);
      x = -w / 2;
      y = -h / 2;
      childOriginX = unrotRect.left + w / 2;
      childOriginY = unrotRect.top + h / 2;
    } else {
      w = el.offsetWidth || r.width;
      h = el.offsetHeight || r.height;
      x = r.left - pageOriginX;
      y = r.top - pageOriginY;
    }
  } else {
    const r = el.getBoundingClientRect();
    x = r.left - pageOriginX;
    y = r.top - pageOriginY;
    w = r.width;
    h = r.height;
  }

  const radii: [number, number, number, number] = [
    parsePx(cs.borderTopLeftRadius),
    parsePx(cs.borderTopRightRadius),
    parsePx(cs.borderBottomRightRadius),
    parsePx(cs.borderBottomLeftRadius),
  ];

  if (w > 0 && h > 0) {
    // 1. Background color
    if (!isTransparentColor(cs.backgroundColor)) {
      ctx.save();
      buildRoundedRectPath(ctx, x, y, w, h, radii);
      ctx.fillStyle = cs.backgroundColor;
      ctx.fill();
      ctx.restore();
    }

    // 2. Background gradient or image
    if (cs.backgroundImage && cs.backgroundImage !== "none") {
      if (cs.backgroundImage.includes("linear-gradient(")) {
        const grad = tryCreateLinearGradient(ctx, cs.backgroundImage, x, y, w, h);
        if (grad) {
          ctx.save();
          buildRoundedRectPath(ctx, x, y, w, h, radii);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.restore();
        }
      } else if (cs.backgroundImage.includes("url(")) {
        const m = /url\(["']?([^"')]+)["']?\)/.exec(cs.backgroundImage);
        const bgImg = m && m[1] ? bgMap.get(m[1]) : undefined;
        if (bgImg) {
          ctx.save();
          buildRoundedRectPath(ctx, x, y, w, h, radii);
          ctx.clip();
          drawObjectFitImage(
            ctx,
            bgImg,
            bgImg.naturalWidth,
            bgImg.naturalHeight,
            x,
            y,
            w,
            h,
            cs.backgroundSize === "contain" ? "contain" : "cover"
          );
          ctx.restore();
        }
      }
    }
  }

  // 3. Overflow clip
  const clipsOverflow =
    w > 0 &&
    h > 0 &&
    (cs.overflowX === "hidden" ||
      cs.overflowY === "hidden" ||
      cs.overflow === "hidden");
  if (clipsOverflow) {
    buildRoundedRectPath(ctx, x, y, w, h, radii);
    ctx.clip();
  }

  // 4. Replaced content: <img> or <canvas>
  if (el instanceof HTMLImageElement) {
    if (el.complete && el.naturalWidth > 0 && w > 0 && h > 0) {
      const padL = parsePx(cs.paddingLeft) + parsePx(cs.borderLeftWidth);
      const padT = parsePx(cs.paddingTop) + parsePx(cs.borderTopWidth);
      const padR = parsePx(cs.paddingRight) + parsePx(cs.borderRightWidth);
      const padB = parsePx(cs.paddingBottom) + parsePx(cs.borderBottomWidth);
      drawObjectFitImage(
        ctx,
        el,
        el.naturalWidth,
        el.naturalHeight,
        x + padL,
        y + padT,
        Math.max(0, w - padL - padR),
        Math.max(0, h - padT - padB),
        cs.objectFit || "fill"
      );
    }
  } else if (el instanceof HTMLCanvasElement) {
    if (el.width > 0 && el.height > 0 && w > 0 && h > 0) {
      ctx.drawImage(el, x, y, w, h);
    }
  }

  // 5. List marker for display: list-item
  if (
    cs.display === "list-item" &&
    cs.listStyleType &&
    cs.listStyleType !== "none" &&
    !hasTransform
  ) {
    const parent = el.parentElement;
    const siblings = parent
      ? Array.from(parent.children).filter(
          (s) => window.getComputedStyle(s).display === "list-item"
        )
      : [el];
    const startAttr =
      parent instanceof HTMLOListElement && parent.start ? parent.start : 1;
    const idx1 = startAttr + Math.max(0, siblings.indexOf(el));
    const marker = formatListMarker(cs.listStyleType, idx1);
    if (marker) {
      const fontSizePx = parsePx(cs.fontSize) || 13;
      const lineHeightPx = parsePx(cs.lineHeight) || fontSizePx * 1.35;
      ctx.save();
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fontSizePx}px ${cs.fontFamily}`;
      ctx.fillStyle = cs.color || "#0f172a";
      ctx.textBaseline = "alphabetic";
      const mw = ctx.measureText(marker).width;
      ctx.fillText(marker, x - mw - 6, y + Math.min(h, lineHeightPx) * 0.78);
      ctx.restore();
    }
  }

  // 6. Direct text nodes & child elements (sorted by z-index where applicable)
  const childElements: Element[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === Node.TEXT_NODE) {
      drawTextNodeTokens(ctx, n as Text, cs, childOriginX, childOriginY);
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      childElements.push(n as Element);
    }
  }

  // Paint child elements respecting z-index order
  const orderedChildren = childElements
    .map((child, domIdx) => {
      const ccs = window.getComputedStyle(child);
      const z =
        ccs.position !== "static" && ccs.zIndex !== "auto"
          ? parseInt(ccs.zIndex, 10) || 0
          : 0;
      return { child, z, domIdx };
    })
    .sort((a, b) => (a.z !== b.z ? a.z - b.z : a.domIdx - b.domIdx));

  for (const item of orderedChildren) {
    paintElementRecursive(
      ctx,
      item.child,
      childOriginX,
      childOriginY,
      svgMap,
      bgMap,
      insideTransformedSubtree || Boolean(hasTransform)
    );
  }

  if (savedInlineTransform !== null) {
    el.style.transform = savedInlineTransform;
  }

  // 7. Borders (drawn above background & clipped inner fill)
  if (w > 0 && h > 0) {
    const bt = parsePx(cs.borderTopWidth);
    const br = parsePx(cs.borderRightWidth);
    const bb = parsePx(cs.borderBottomWidth);
    const bl = parsePx(cs.borderLeftWidth);
    const uniformRounded =
      bt > 0 &&
      bt === br &&
      bt === bb &&
      bt === bl &&
      radii.some((r) => r > 0) &&
      cs.borderTopColor === cs.borderRightColor;

    if (uniformRounded) {
      ctx.save();
      ctx.strokeStyle = cs.borderTopColor;
      ctx.lineWidth = bt;
      if (cs.borderTopStyle === "dashed") {
        ctx.setLineDash([Math.max(4, bt * 2.5), Math.max(3, bt * 2)]);
      } else if (cs.borderTopStyle === "dotted") {
        ctx.setLineDash([Math.max(1.5, bt), Math.max(2, bt * 1.5)]);
      }
      buildRoundedRectPath(
        ctx,
        x + bt / 2,
        y + bt / 2,
        Math.max(0, w - bt),
        Math.max(0, h - bt),
        radii
      );
      ctx.stroke();
      ctx.restore();
    } else {
      if (bt > 0) {
        drawBorderSide(
          ctx,
          x,
          y + bt / 2,
          x + w,
          y + bt / 2,
          bt,
          cs.borderTopStyle,
          cs.borderTopColor,
          0,
          1
        );
      }
      if (bb > 0) {
        drawBorderSide(
          ctx,
          x,
          y + h - bb / 2,
          x + w,
          y + h - bb / 2,
          bb,
          cs.borderBottomStyle,
          cs.borderBottomColor,
          0,
          1
        );
      }
      if (bl > 0) {
        drawBorderSide(
          ctx,
          x + bl / 2,
          y,
          x + bl / 2,
          y + h,
          bl,
          cs.borderLeftStyle,
          cs.borderLeftColor,
          1,
          0
        );
      }
      if (br > 0) {
        drawBorderSide(
          ctx,
          x + w - br / 2,
          y,
          x + w - br / 2,
          y + h,
          br,
          cs.borderRightStyle,
          cs.borderRightColor,
          1,
          0
        );
      }
    }
  }

  ctx.restore();
}

async function renderClonedSheetToJpeg(
  sheetClone: HTMLElement,
  scale = 2.25
): Promise<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number }> {
  // Strip outer preview card rounding/border/shadow so the A4 paper edge is crisp
  sheetClone.style.borderRadius = "0px";
  sheetClone.style.boxShadow = "none";
  if (sheetClone.classList.contains("border-slate-200/90")) {
    sheetClone.classList.remove("border-slate-200/90", "border");
  }

  // Wait for fonts & images inside the clone
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
  const imgs = Array.from(sheetClone.querySelectorAll("img"));
  await Promise.all(
    imgs.map(async (im) => {
      if (!im.complete) {
        await new Promise<void>((res) => {
          im.onload = () => res();
          im.onerror = () => res();
        });
      }
      if (typeof im.decode === "function") {
        await im.decode().catch(() => {});
      }
    })
  );

  const [svgMap, bgMap] = await Promise.all([
    preloadSvgImages(sheetClone),
    preloadBgImages(sheetClone),
  ]);

  const rect = sheetClone.getBoundingClientRect();
  const cssW = Math.max(100, rect.width || A4_CSS_W);
  const cssH = Math.max(100, rect.height || A4_CSS_H);
  const widthPx = Math.round(cssW * scale);
  const heightPx = Math.round(cssH * scale);

  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D PDF rendering context.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, widthPx, heightPx);
  ctx.save();
  ctx.scale(scale, scale);

  paintElementRecursive(
    ctx,
    sheetClone,
    rect.left,
    rect.top,
    svgMap,
    bgMap,
    false
  );

  ctx.restore();

  const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.92);
  return {
    jpegBytes: dataUrlToUint8Array(jpegDataUrl),
    widthPx,
    heightPx,
  };
}

/**
 * Renders a `DocumentLetterheadSheet` container (`.letterhead-pages`) into a
 * multi-page ISO A4 PDF (`Uint8Array`, `Blob`, `dataUrl`, plus measured
 * `eSignSlot` coordinates in PDF points if `[data-esign-slot="true"]` exists).
 */
export async function renderLetterheadElementToPdf(
  sheetRootEl: HTMLElement
): Promise<{
  pdfBytes: Uint8Array;
  blob: Blob;
  dataUrl: string;
  sizeBytes: number;
  pageCount: number;
  eSignSlot: ESignSlotRect | null;
}> {
  const sourceSheets = Array.from(
    sheetRootEl.querySelectorAll<HTMLElement>(".letterhead-print-sheet")
  );
  const targets = sourceSheets.length > 0 ? sourceSheets : [sheetRootEl];

  const offscreenHost = document.createElement("div");
  Object.assign(offscreenHost.style, {
    position: "fixed",
    left: "-14000px",
    top: "0px",
    width: "210mm",
    background: "#ffffff",
    zIndex: "-9999",
    pointerEvents: "none",
  });
  document.body.appendChild(offscreenHost);

  try {
    let eSignSlot: ESignSlotRect | null = null;
    const jpegPages: Array<{
      jpegBytes: Uint8Array;
      widthPx: number;
      heightPx: number;
    }> = [];

    for (let pIdx = 0; pIdx < targets.length; pIdx++) {
      offscreenHost.innerHTML = "";
      const clone = targets[pIdx].cloneNode(true) as HTMLElement;
      offscreenHost.appendChild(clone);

      // Measure E-Sign slot in unscaled 1:1 A4 CSS coordinates BEFORE hiding .no-print
      const slotEl = clone.querySelector<HTMLElement>('[data-esign-slot="true"]');
      if (slotEl) {
        const pageRect = clone.getBoundingClientRect();
        const slotRect = slotEl.getBoundingClientRect();
        if (pageRect.width > 0 && pageRect.height > 0 && slotRect.width > 0) {
          const leftCss = Math.max(0, slotRect.left - pageRect.left);
          const topCss = Math.max(0, slotRect.top - pageRect.top);
          const wCss = slotRect.width;
          const hCss = Math.max(32, slotRect.height);
          eSignSlot = {
            pageIndex: pIdx,
            xPt: +((leftCss / pageRect.width) * A4_WIDTH_PT).toFixed(2),
            yPt: +(
              A4_HEIGHT_PT -
              ((topCss + hCss) / pageRect.height) * A4_HEIGHT_PT
            ).toFixed(2),
            wPt: +((wCss / pageRect.width) * A4_WIDTH_PT).toFixed(2),
            hPt: +((hCss / pageRect.height) * A4_HEIGHT_PT).toFixed(2),
          };
        }
      }

      // Remove editor-only resize/rotate handles and outlines
      clone
        .querySelectorAll<HTMLElement>("[data-sign-asset]")
        .forEach((sa) => {
          sa.style.outline = "none";
          sa.style.boxShadow = "none";
        });

      const rendered = await renderClonedSheetToJpeg(clone, 2.25);
      jpegPages.push(rendered);
    }

    const pdfBytes = encodeJpegPagesToA4Pdf(jpegPages);
    const blob = new Blob([pdfBytes.buffer as ArrayBuffer], {
      type: "application/pdf",
    });
    const b64 = uint8ArrayToBase64(pdfBytes);
    return {
      pdfBytes,
      blob,
      dataUrl: `data:application/pdf;base64,${b64}`,
      sizeBytes: pdfBytes.length,
      pageCount: jpegPages.length,
      eSignSlot,
    };
  } finally {
    if (offscreenHost.parentNode) {
      offscreenHost.parentNode.removeChild(offscreenHost);
    }
  }
}

export async function downloadLetterheadSheetAsPdf(
  sheetRootEl: HTMLElement | null,
  documentTitle: string
): Promise<void> {
  if (!sheetRootEl) return;
  const { blob } = await renderLetterheadElementToPdf(sheetRootEl);
  triggerBlobDownload(blob, ensurePdfFileName(null, documentTitle));
}

async function convertStandaloneHtmlDataUrlToPdfBlob(
  htmlDataUrl: string
): Promise<Blob> {
  const bytes = dataUrlToUint8Array(htmlDataUrl);
  const html = new TextDecoder("utf-8").decode(bytes);

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, {
    position: "fixed",
    left: "-14000px",
    top: "0px",
    width: `${Math.ceil(A4_CSS_W)}px`,
    height: `${Math.ceil(A4_CSS_H)}px`,
    border: "0",
    background: "#ffffff",
    zIndex: "-9999",
    pointerEvents: "none",
  });
  document.body.appendChild(iframe);

  try {
    const fDoc = iframe.contentDocument;
    if (!fDoc) throw new Error("Iframe unavailable");
    fDoc.open();
    fDoc.write(html);
    fDoc.close();

    await new Promise<void>((r) => window.setTimeout(r, 120));
    const imgs = Array.from(fDoc.querySelectorAll("img"));
    await Promise.all(
      imgs.map(
        (im) =>
          im.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                im.onload = () => res();
                im.onerror = () => res();
              })
      )
    );

    const sheetEl =
      fDoc.querySelector<HTMLElement>(".page") ||
      fDoc.body;
    const totalH = Math.max(A4_CSS_H, sheetEl.scrollHeight);
    iframe.style.height = `${Math.ceil(totalH)}px`;
    await new Promise<void>((r) => window.setTimeout(r, 40));

    const [svgMap, bgMap] = await Promise.all([
      preloadSvgImages(sheetEl),
      preloadBgImages(sheetEl),
    ]);

    const numPages = Math.max(1, Math.ceil(totalH / A4_CSS_H - 0.04));
    const scale = 2.25;
    const widthPx = Math.round(A4_CSS_W * scale);
    const heightPx = Math.round(A4_CSS_H * scale);
    const rootRect = sheetEl.getBoundingClientRect();
    const jpegPages: Array<{
      jpegBytes: Uint8Array;
      widthPx: number;
      heightPx: number;
    }> = [];

    for (let p = 0; p < numPages; p++) {
      const canvas = document.createElement("canvas");
      canvas.width = widthPx;
      canvas.height = heightPx;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, widthPx, heightPx);
      ctx.save();
      ctx.scale(scale, scale);
      paintElementRecursive(
        ctx,
        sheetEl,
        rootRect.left,
        rootRect.top + p * A4_CSS_H,
        svgMap,
        bgMap,
        false
      );
      ctx.restore();
      jpegPages.push({
        jpegBytes: dataUrlToUint8Array(canvas.toDataURL("image/jpeg", 0.92)),
        widthPx,
        heightPx,
      });
    }

    const pdfBytes = encodeJpegPagesToA4Pdf(jpegPages);
    return new Blob([pdfBytes.buffer as ArrayBuffer], {
      type: "application/pdf",
    });
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

async function convertImageDataUrlToPdfBlob(
  imageDataUrl: string,
  eSignFooter?: {
    signedByName?: string | null;
    signedByRole?: string | null;
    signedAt?: string | null;
    signatureDataUrl?: string | null;
    label?: string | null;
  }
): Promise<Blob> {
  const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("Image load failed"));
      im.src = src;
    });

  const mainImg = await loadImg(imageDataUrl);
  const scale = 2.25;
  const widthPx = Math.round(A4_CSS_W * scale);
  const heightPx = Math.round(A4_CSS_H * scale);
  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, widthPx, heightPx);

  const margin = Math.round(36 * scale);
  const reserveBottom = eSignFooter?.signedByName ? Math.round(92 * scale) : 0;
  const availW = widthPx - margin * 2;
  const availH = heightPx - margin * 2 - reserveBottom;
  const fit = Math.min(
    availW / Math.max(1, mainImg.naturalWidth),
    availH / Math.max(1, mainImg.naturalHeight)
  );
  const dw = mainImg.naturalWidth * fit;
  const dh = mainImg.naturalHeight * fit;
  const dx = margin + (availW - dw) / 2;
  const dy = margin + (availH - dh) / 2;
  ctx.drawImage(mainImg, dx, dy, dw, dh);

  if (eSignFooter?.signedByName) {
    const bx = margin;
    const by = heightPx - margin - Math.round(74 * scale);
    const bw = availW;
    const bh = Math.round(68 * scale);
    ctx.fillStyle = "#ecfdf5";
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 1.5 * scale;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = "#065f46";
    ctx.font = `bold ${Math.round(11 * scale)}px sans-serif`;
    ctx.fillText(
      eSignFooter.label || "Accepted & Electronically Signed By Recipient",
      bx + Math.round(14 * scale),
      by + Math.round(24 * scale)
    );
    ctx.fillStyle = "#047857";
    ctx.font = `600 ${Math.round(10 * scale)}px sans-serif`;
    const ts = eSignFooter.signedAt
      ? new Date(eSignFooter.signedAt).toLocaleString()
      : "";
    ctx.fillText(
      `✓ E-Signed by ${eSignFooter.signedByName} (${eSignFooter.signedByRole || ""}) ${ts ? `• ${ts}` : ""}`,
      bx + Math.round(14 * scale),
      by + Math.round(48 * scale)
    );

    if (eSignFooter.signatureDataUrl) {
      try {
        const sigIm = await loadImg(eSignFooter.signatureDataUrl);
        const sFit = Math.min(
          (150 * scale) / Math.max(1, sigIm.naturalWidth),
          (48 * scale) / Math.max(1, sigIm.naturalHeight)
        );
        const sw = sigIm.naturalWidth * sFit;
        const sh = sigIm.naturalHeight * sFit;
        ctx.drawImage(
          sigIm,
          bx + bw - sw - Math.round(16 * scale),
          by + (bh - sh) / 2,
          sw,
          sh
        );
      } catch {}
    }
  }

  const pdfBytes = encodeJpegPagesToA4Pdf([
    {
      jpegBytes: dataUrlToUint8Array(canvas.toDataURL("image/jpeg", 0.92)),
      widthPx,
      heightPx,
    },
  ]);
  return new Blob([pdfBytes.buffer as ArrayBuffer], {
    type: "application/pdf",
  });
}

/**
 * Guarantees that ANY document fetched from Employee Vault (`application/pdf`,
 * `text/html`, `image/*`, etc.) downloads strictly as a valid `.pdf` file.
 */
export async function downloadVaultDocumentAsPdf(doc: {
  title?: string;
  fileName?: string;
  mimeType: string;
  fileDataUrl: string;
  eSignStatus?: string;
  eSignLabel?: string | null;
  eSignedByName?: string | null;
  eSignedByRole?: string | null;
  eSignedAt?: string | null;
  eSignatureDataUrl?: string | null;
}): Promise<void> {
  const outName = ensurePdfFileName(doc.fileName, doc.title);
  const mime = (doc.mimeType || "").toLowerCase();

  if (
    mime === "application/pdf" ||
    doc.fileDataUrl.startsWith("data:application/pdf")
  ) {
    const bytes = dataUrlToUint8Array(doc.fileDataUrl);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: "application/pdf",
    });
    triggerBlobDownload(blob, outName);
    return;
  }

  if (mime === "text/html" || doc.fileDataUrl.startsWith("data:text/html")) {
    const blob = await convertStandaloneHtmlDataUrlToPdfBlob(doc.fileDataUrl);
    triggerBlobDownload(blob, outName);
    return;
  }

  if (mime.startsWith("image/") || doc.fileDataUrl.startsWith("data:image/")) {
    const blob = await convertImageDataUrlToPdfBlob(
      doc.fileDataUrl,
      doc.eSignStatus === "SIGNED"
        ? {
            signedByName: doc.eSignedByName,
            signedByRole: doc.eSignedByRole,
            signedAt: doc.eSignedAt,
            signatureDataUrl: doc.eSignatureDataUrl,
            label: doc.eSignLabel,
          }
        : undefined
    );
    triggerBlobDownload(blob, outName);
    return;
  }

  // Fallback for any other text/plain or binary payload: render into an A4 HTML wrapper -> PDF
  const safeTitle = (doc.title || outName)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const fallbackHtml = `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:48px;color:#0f172a;"><h2>${safeTitle}</h2><p style="font-size:12px;color:#475569;">Exported from OpsPulse Employee Document Vault</p></body></html>`;
  const htmlUrl = `data:text/html;charset=utf-8,${encodeURIComponent(fallbackHtml)}`;
  const blob = await convertStandaloneHtmlDataUrlToPdfBlob(htmlUrl);
  triggerBlobDownload(blob, outName);
}
