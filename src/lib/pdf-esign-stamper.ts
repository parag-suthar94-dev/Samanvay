import zlib from "node:zlib";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

export interface ESignSlotRect {
  /** Zero-based A4 page index where the recipient E-Sign slot appears. */
  pageIndex: number;
  /** Left X in PDF points (origin at bottom-left of 595.28 x 841.89 A4 page). */
  xPt: number;
  /** Bottom Y in PDF points (origin at bottom-left of 595.28 x 841.89 A4 page). */
  yPt: number;
  /** Slot width in PDF points. */
  wPt: number;
  /** Slot height in PDF points. */
  hPt: number;
}

export interface ParsedESignMeta {
  roles: string[];
  slot: ESignSlotRect | null;
}

export function serializeESignMeta(
  roles: string[],
  slot?: ESignSlotRect | null
): string {
  const cleanRoles = roles.map((r) => String(r).trim()).filter(Boolean);
  if (!slot) {
    return JSON.stringify(cleanRoles);
  }
  return JSON.stringify({
    roles: cleanRoles,
    slot: {
      pageIndex: Math.max(0, Math.floor(Number(slot.pageIndex) || 0)),
      xPt: Number(slot.xPt) || 320,
      yPt: Number(slot.yPt) || 120,
      wPt: Math.max(60, Number(slot.wPt) || 160),
      hPt: Math.max(24, Number(slot.hPt) || 38),
    },
  });
}

export function parseESignMeta(raw?: string | null): ParsedESignMeta {
  if (!raw) return { roles: [], slot: null };
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return {
        roles: parsed.map((r) => String(r).trim()).filter(Boolean),
        slot: null,
      };
    }
    if (parsed && typeof parsed === "object") {
      const roles = Array.isArray(parsed.roles)
        ? parsed.roles.map((r: unknown) => String(r).trim()).filter(Boolean)
        : [];
      const s = parsed.slot;
      const slot: ESignSlotRect | null =
        s &&
        typeof s === "object" &&
        Number.isFinite(Number(s.xPt)) &&
        Number.isFinite(Number(s.yPt))
          ? {
              pageIndex: Math.max(0, Math.floor(Number(s.pageIndex) || 0)),
              xPt: Number(s.xPt),
              yPt: Number(s.yPt),
              wPt: Math.max(60, Number(s.wPt) || 160),
              hPt: Math.max(24, Number(s.hPt) || 38),
            }
          : null;
      return { roles, slot };
    }
  } catch {
    // ignore malformed json
  }
  return { roles: [], slot: null };
}

interface DecodedPng {
  width: number;
  height: number;
  rgb: Buffer;
  alpha: Buffer;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure-Node PNG decoder supporting 8-bit RGBA (6), RGB (2), Gray+Alpha (4),
 * Gray (0), and Indexed Palette (3) PNGs.
 */
function decodePngBuffer(buf: Buffer): DecodedPng | null {
  if (
    buf.length < 33 ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47
  ) {
    return null;
  }

  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > buf.length) break;
    const chunk = buf.subarray(dataStart, dataEnd);

    if (type === "IHDR" && len >= 13) {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      interlace = chunk[12];
    } else if (type === "PLTE") {
      palette = Buffer.from(chunk);
    } else if (type === "tRNS") {
      trns = Buffer.from(chunk);
    } else if (type === "IDAT") {
      idatChunks.push(chunk);
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8 || interlace !== 0 || idatChunks.length === 0) {
    return null;
  }

  const channels =
    colorType === 6
      ? 4
      : colorType === 2
      ? 3
      : colorType === 4
      ? 2
      : colorType === 0 || colorType === 3
      ? 1
      : 0;
  if (channels === 0) return null;

  let inflated: Buffer;
  try {
    inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  } catch {
    return null;
  }

  const bpp = channels;
  const stride = width * bpp;
  if (inflated.length < (stride + 1) * height) return null;

  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const byte = inflated[srcRow + x];
      const a = x >= bpp ? raw[dstRow + x - bpp] : 0;
      const b = y > 0 ? raw[prevRow + x] : 0;
      const c = x >= bpp && y > 0 ? raw[prevRow + x - bpp] : 0;

      if (filter === 0) raw[dstRow + x] = byte;
      else if (filter === 1) raw[dstRow + x] = (byte + a) & 0xff;
      else if (filter === 2) raw[dstRow + x] = (byte + b) & 0xff;
      else if (filter === 3) raw[dstRow + x] = (byte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) raw[dstRow + x] = (byte + paethPredictor(a, b, c)) & 0xff;
      else raw[dstRow + x] = byte;
    }
  }

  const pixelCount = width * height;
  const rgb = Buffer.alloc(pixelCount * 3);
  const alpha = Buffer.alloc(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    if (colorType === 6) {
      rgb[i * 3] = raw[i * 4];
      rgb[i * 3 + 1] = raw[i * 4 + 1];
      rgb[i * 3 + 2] = raw[i * 4 + 2];
      alpha[i] = raw[i * 4 + 3];
    } else if (colorType === 2) {
      rgb[i * 3] = raw[i * 3];
      rgb[i * 3 + 1] = raw[i * 3 + 1];
      rgb[i * 3 + 2] = raw[i * 3 + 2];
      alpha[i] = 255;
    } else if (colorType === 4) {
      const g = raw[i * 2];
      rgb[i * 3] = g;
      rgb[i * 3 + 1] = g;
      rgb[i * 3 + 2] = g;
      alpha[i] = raw[i * 2 + 1];
    } else if (colorType === 0) {
      const g = raw[i];
      rgb[i * 3] = g;
      rgb[i * 3 + 1] = g;
      rgb[i * 3 + 2] = g;
      alpha[i] = 255;
    } else if (colorType === 3 && palette) {
      const idx = raw[i];
      rgb[i * 3] = palette[idx * 3] ?? 0;
      rgb[i * 3 + 1] = palette[idx * 3 + 1] ?? 0;
      rgb[i * 3 + 2] = palette[idx * 3 + 2] ?? 0;
      alpha[i] = trns && idx < trns.length ? trns[idx] : 255;
    }
  }

  return { width, height, rgb, alpha };
}

function escapePdfLiteral(text: string): string {
  // Replace non-WinAnsi characters (e.g. bullet • -> -) and escape PDF parens/backslashes
  const ascii = text
    .replace(/\u2022/g, "-")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E]/g, "");
  return ascii
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function parseDataUrlToBuffer(dataUrl: string): Buffer | null {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return null;
  const meta = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  if (meta.includes(";base64")) {
    return Buffer.from(payload, "base64");
  }
  return Buffer.from(decodeURIComponent(payload), "utf-8");
}

interface PageObjInfo {
  objNum: number;
  genNum: number;
  dictText: string;
  mediaBox: [number, number, number, number];
}

function findPdfPageObjects(pdfBuf: Buffer): {
  pages: PageObjInfo[];
  maxObjNum: number;
  prevXrefOffset: number | null;
  rootRef: string | null;
  hasClassicXref: boolean;
} {
  const latin = pdfBuf.toString("latin1");
  const startxrefMatch = /startxref\s+(\d+)\s+%%EOF[\s\r\n]*$/.exec(
    latin.slice(Math.max(0, latin.length - 2048))
  );
  const prevXrefOffset = startxrefMatch ? Number(startxrefMatch[1]) : null;
  const hasClassicXref =
    prevXrefOffset !== null &&
    latin.slice(prevXrefOffset, prevXrefOffset + 10).startsWith("xref");

  let maxObjNum = 0;
  const objMap = new Map<number, { gen: number; body: string }>();
  const objRegex = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)endobj/g;
  let m: RegExpExecArray | null;
  while ((m = objRegex.exec(latin)) !== null) {
    const num = Number(m[1]);
    const gen = Number(m[2]);
    if (num > maxObjNum) maxObjNum = num;
    // Skip stream bodies to keep dictionary parsing fast & clean
    const rawBody = m[3];
    const streamIdx = rawBody.indexOf("stream");
    const dictOnly = streamIdx !== -1 ? rawBody.slice(0, streamIdx) : rawBody;
    objMap.set(num, { gen, body: dictOnly });
  }

  const trailerMatch = /trailer\s*<<([\s\S]*?)>>/.exec(
    latin.slice(Math.max(0, latin.length - 4096))
  );
  const rootMatch = trailerMatch
    ? /\/Root\s+(\d+\s+\d+\s+R)/.exec(trailerMatch[1])
    : /\/Type\s*\/Catalog[\s\S]*?/.exec(latin);
  let rootRef: string | null = rootMatch && rootMatch[1] ? rootMatch[1] : null;
  if (!rootRef) {
    for (const [num, info] of objMap.entries()) {
      if (/\/Type\s*\/Catalog\b/.test(info.body)) {
        rootRef = `${num} ${info.gen} R`;
        break;
      }
    }
  }

  // Collect /Type /Page (not /Pages) in page-tree Kids order when possible
  const pageList: PageObjInfo[] = [];
  const defaultBox: [number, number, number, number] = [0, 0, 595.28, 841.89];

  const extractBox = (
    dict: string,
    fallback: [number, number, number, number]
  ): [number, number, number, number] => {
    const bm =
      /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(
        dict
      );
    if (!bm) return fallback;
    return [Number(bm[1]), Number(bm[2]), Number(bm[3]), Number(bm[4])];
  };

  const visited = new Set<number>();
  const walkPagesNode = (
    objNum: number,
    inheritedBox: [number, number, number, number]
  ) => {
    if (visited.has(objNum)) return;
    visited.add(objNum);
    const entry = objMap.get(objNum);
    if (!entry) return;
    const box = extractBox(entry.body, inheritedBox);
    if (/\/Type\s*\/Pages\b/.test(entry.body)) {
      const kidsMatch = /\/Kids\s*\[([\s\S]*?)\]/.exec(entry.body);
      if (kidsMatch) {
        const refRe = /(\d+)\s+\d+\s+R/g;
        let rm: RegExpExecArray | null;
        while ((rm = refRe.exec(kidsMatch[1])) !== null) {
          walkPagesNode(Number(rm[1]), box);
        }
      }
    } else if (/\/Type\s*\/Page\b(?!s)/.test(entry.body)) {
      pageList.push({
        objNum,
        genNum: entry.gen,
        dictText: entry.body,
        mediaBox: box,
      });
    }
  };

  if (rootRef) {
    const rootNum = parseInt(rootRef, 10);
    const rootEntry = objMap.get(rootNum);
    if (rootEntry) {
      const pagesRef = /\/Pages\s+(\d+)\s+\d+\s+R/.exec(rootEntry.body);
      if (pagesRef) {
        walkPagesNode(Number(pagesRef[1]), defaultBox);
      }
    }
  }

  if (pageList.length === 0) {
    for (const [num, entry] of objMap.entries()) {
      if (/\/Type\s*\/Page\b(?!s)/.test(entry.body)) {
        pageList.push({
          objNum: num,
          genNum: entry.gen,
          dictText: entry.body,
          mediaBox: extractBox(entry.body, defaultBox),
        });
      }
    }
  }

  return {
    pages: pageList,
    maxObjNum,
    prevXrefOffset,
    rootRef,
    hasClassicXref,
  };
}

function buildUpdatedPageDict(
  originalDictText: string,
  sigImName: string,
  sigImObjNum: number,
  fontName: string,
  fontObjNum: number,
  overlayStreamObjNum: number
): string {
  // Trim outer << and >>
  const start = originalDictText.indexOf("<<");
  const end = originalDictText.lastIndexOf(">>");
  let inner =
    start !== -1 && end !== -1 && end > start
      ? originalDictText.slice(start + 2, end).trim()
      : originalDictText.trim();

  // 1. Append overlayStreamObjNum to /Contents
  const contentsArrRe = /\/Contents\s*\[([\s\S]*?)\]/;
  const contentsRefRe = /\/Contents\s+(\d+\s+\d+\s+R)/;
  if (contentsArrRe.test(inner)) {
    inner = inner.replace(
      contentsArrRe,
      (_m, arr) => `/Contents [${arr.trim()} ${overlayStreamObjNum} 0 R]`
    );
  } else if (contentsRefRe.test(inner)) {
    inner = inner.replace(
      contentsRefRe,
      (_m, ref) => `/Contents [${ref} ${overlayStreamObjNum} 0 R]`
    );
  } else {
    inner += `\n/Contents [${overlayStreamObjNum} 0 R]`;
  }

  // 2. Inject XObject & Font into /Resources (handles inline <<...>> or indirect R)
  // If /Resources is an indirect reference `N 0 R` or complex nested dict, safest way in PDF
  // when inline /Resources exists is adding to /XObject and /Font, or if indirect, keeping existing
  // XObjects if possible. Let's inspect /Resources:
  if (/\/Resources\s+\d+\s+\d+\s+R/.test(inner)) {
    // Cannot blindly overwrite indirect resources without losing existing XObjects;
    // return empty string to signal Quartz fallback for indirect-resource external PDFs.
    return "";
  }

  if (/\/Resources\s*<</.test(inner)) {
    // Inject or augment /XObject and /Font inside /Resources << ... >>
    if (/\/XObject\s*<</.test(inner)) {
      inner = inner.replace(
        /\/XObject\s*<</,
        `/XObject << /${sigImName} ${sigImObjNum} 0 R `
      );
    } else {
      inner = inner.replace(
        /\/Resources\s*<</,
        `/Resources << /XObject << /${sigImName} ${sigImObjNum} 0 R >> `
      );
    }
    if (/\/Font\s*<</.test(inner)) {
      inner = inner.replace(
        /\/Font\s*<</,
        `/Font << /${fontName} ${fontObjNum} 0 R `
      );
    } else {
      inner = inner.replace(
        /\/Resources\s*<</,
        `/Resources << /Font << /${fontName} ${fontObjNum} 0 R >> `
      );
    }
  } else {
    inner += `\n/Resources << /XObject << /${sigImName} ${sigImObjNum} 0 R >> /Font << /${fontName} ${fontObjNum} 0 R >> >>`;
  }

  return `<< ${inner} >>`;
}

function stampViaQuartzFallback(
  pdfBuf: Buffer,
  pngBuf: Buffer,
  slot: ESignSlotRect | null,
  captionLine: string,
  headerLabel: string
): Buffer | null {
  if (process.platform !== "darwin") return null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "opspulse-esign-"));
  const inPdf = path.join(tmpDir, "in.pdf");
  const sigPng = path.join(tmpDir, "sig.png");
  const outPdf = path.join(tmpDir, "out.pdf");
  try {
    fs.writeFileSync(inPdf, pdfBuf);
    fs.writeFileSync(sigPng, pngBuf);
    const py = `
import sys, json
import Quartz
import Foundation

in_pdf, sig_png, out_pdf, meta_json = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
meta = json.loads(meta_json)

doc = Quartz.CGPDFDocumentCreateWithURL(Foundation.NSURL.fileURLWithPath_(in_pdf))
if doc is None:
    sys.exit(2)
num_pages = Quartz.CGPDFDocumentGetNumberOfPages(doc)
if num_pages < 1:
    sys.exit(3)

img_src = Quartz.CGImageSourceCreateWithURL(Foundation.NSURL.fileURLWithPath_(sig_png), None)
sig_img = Quartz.CGImageSourceCreateImageAtIndex(img_src, 0, None) if img_src else None
img_w = Quartz.CGImageGetWidth(sig_img) if sig_img else 200
img_h = Quartz.CGImageGetHeight(sig_img) if sig_img else 60

out_url = Foundation.NSURL.fileURLWithPath_(out_pdf)
ctx = Quartz.CGPDFContextCreateWithURL(out_url, None, None)

target_idx = meta.get("pageIndex")
if target_idx is None or target_idx < 0 or target_idx >= num_pages:
    target_idx = num_pages - 1

for pno in range(1, num_pages + 1):
    page = Quartz.CGPDFDocumentGetPage(doc, pno)
    box = Quartz.CGPDFPageGetBoxRect(page, Quartz.kCGPDFMediaBox)
    Quartz.CGPDFContextBeginPage(ctx, {Quartz.kCGPDFContextMediaBox: box})
    Quartz.CGContextDrawPDFPage(ctx, page)
    if (pno - 1) == target_idx and sig_img is not None:
        slot = meta.get("slot")
        if slot:
            sx, sy, sw, sh = float(slot["xPt"]), float(slot["yPt"]), float(slot["wPt"]), float(slot["hPt"])
            avail_h = max(18.0, sh - 9.0)
            scale = min(sw / max(1.0, img_w), avail_h / max(1.0, img_h))
            dw, dh = img_w * scale, img_h * scale
            Quartz.CGContextDrawImage(ctx, Foundation.NSMakeRect(sx, sy + 9.0, dw, dh), sig_img)
            Quartz.CGContextSelectFont(ctx, b"Helvetica-Bold", 6.8, Quartz.kCGEncodingMacRoman)
            Quartz.CGContextSetRGBFillColor(ctx, 0.016, 0.47, 0.34, 1.0)
            Quartz.CGContextShowTextAtPoint(ctx, sx, sy + 1.5, meta["caption"].encode("latin-1", "ignore"))
        else:
            bx, by, bw, bh = 36.0, 24.0, max(240.0, box.size.width - 72.0), 54.0
            Quartz.CGContextSetRGBFillColor(ctx, 0.93, 0.99, 0.96, 0.96)
            Quartz.CGContextSetRGBStrokeColor(ctx, 0.06, 0.72, 0.50, 1.0)
            Quartz.CGContextSetLineWidth(ctx, 1.0)
            r = Foundation.NSMakeRect(bx, by, bw, bh)
            Quartz.CGContextFillRect(ctx, r)
            Quartz.CGContextStrokeRect(ctx, r)
            Quartz.CGContextSelectFont(ctx, b"Helvetica-Bold", 8.0, Quartz.kCGEncodingMacRoman)
            Quartz.CGContextSetRGBFillColor(ctx, 0.02, 0.37, 0.27, 1.0)
            Quartz.CGContextShowTextAtPoint(ctx, bx + 12.0, by + bh - 15.0, meta["header"].encode("latin-1", "ignore"))
            Quartz.CGContextSelectFont(ctx, b"Helvetica-Bold", 7.2, Quartz.kCGEncodingMacRoman)
            Quartz.CGContextShowTextAtPoint(ctx, bx + 12.0, by + 11.0, meta["caption"].encode("latin-1", "ignore"))
            scale = min(140.0 / max(1.0, img_w), 38.0 / max(1.0, img_h))
            dw, dh = img_w * scale, img_h * scale
            Quartz.CGContextDrawImage(ctx, Foundation.NSMakeRect(bx + bw - dw - 14.0, by + (bh - dh) / 2.0, dw, dh), sig_img)
    Quartz.CGPDFContextEndPage(ctx)

Quartz.CGPDFContextClose(ctx)
`;
    const metaPayload = JSON.stringify({
      pageIndex: slot ? slot.pageIndex : null,
      slot,
      caption: captionLine.replace(/\u2022/g, "-"),
      header: headerLabel,
    });
    for (const pyBin of ["/usr/local/bin/python3", "python3", "/usr/bin/python3"]) {
      try {
        execFileSync(pyBin, ["-c", py, inPdf, sigPng, outPdf, metaPayload], {
          timeout: 15000,
        });
        if (fs.existsSync(outPdf)) {
          return fs.readFileSync(outPdf);
        }
      } catch {}
    }
    return null;
  } catch {
    return null;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

/**
 * Stamps a recipient's transparent PNG E-Signature + verified identity & timestamp
 * directly into a Vault PDF (`data:application/pdf;base64,...`).
 */
export function stampESignatureIntoPdfDataUrl(
  pdfDataUrl: string,
  info: {
    signatureDataUrl: string;
    signedByName: string;
    signedByRole: string;
    signedByEmail?: string | null;
    signedAtIso: string;
    label?: string | null;
    slot?: ESignSlotRect | null;
  }
): { fileDataUrl: string; fileSizeBytes: number; mimeType: "application/pdf" } | null {
  const pdfBuf = parseDataUrlToBuffer(pdfDataUrl);
  const sigPngBuf = parseDataUrlToBuffer(info.signatureDataUrl);
  if (!pdfBuf || !sigPngBuf) return null;

  const readableDate = new Date(info.signedAtIso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const captionLine = `E-Signed by ${info.signedByName} (${info.signedByRole}) - ${readableDate}`;
  const headerLabel =
    info.label || "Accepted & Electronically Signed By Recipient";

  const decodedPng = decodePngBuffer(sigPngBuf);
  const parsedPdf = findPdfPageObjects(pdfBuf);

  if (
    decodedPng &&
    parsedPdf.hasClassicXref &&
    parsedPdf.prevXrefOffset !== null &&
    parsedPdf.rootRef &&
    parsedPdf.pages.length > 0
  ) {
    const slot = info.slot || null;
    const targetPageIdx =
      slot && slot.pageIndex >= 0 && slot.pageIndex < parsedPdf.pages.length
        ? slot.pageIndex
        : parsedPdf.pages.length - 1;
    const targetPage = parsedPdf.pages[targetPageIdx];

    const smaskObjNum = parsedPdf.maxObjNum + 1;
    const imgObjNum = parsedPdf.maxObjNum + 2;
    const fontObjNum = parsedPdf.maxObjNum + 3;
    const streamObjNum = parsedPdf.maxObjNum + 4;
    const sigName = `ESigIm${imgObjNum}`;
    const fontName = `ESigF${fontObjNum}`;

    const updatedPageDict = buildUpdatedPageDict(
      targetPage.dictText,
      sigName,
      imgObjNum,
      fontName,
      fontObjNum,
      streamObjNum
    );

    if (updatedPageDict) {
      const rgbDeflated = zlib.deflateSync(decodedPng.rgb);
      const alphaDeflated = zlib.deflateSync(decodedPng.alpha);

      let streamOps = "";
      if (slot) {
        const availH = Math.max(18, slot.hPt - 9);
        const scale = Math.min(
          slot.wPt / Math.max(1, decodedPng.width),
          availH / Math.max(1, decodedPng.height)
        );
        const drawW = +(decodedPng.width * scale).toFixed(2);
        const drawH = +(decodedPng.height * scale).toFixed(2);
        const drawX = +slot.xPt.toFixed(2);
        const drawY = +(slot.yPt + 9).toFixed(2);
        const textY = +(slot.yPt + 1.5).toFixed(2);

        streamOps = [
          "q",
          `${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm`,
          `/${sigName} Do`,
          "Q",
          "q",
          "BT",
          `/${fontName} 6.6 Tf`,
          "0.016 0.471 0.341 rg",
          `1 0 0 1 ${drawX} ${textY} Tm`,
          `(${escapePdfLiteral(captionLine)}) Tj`,
          "ET",
          "Q",
        ].join("\n");
      } else {
        const pageW = targetPage.mediaBox[2] - targetPage.mediaBox[0] || 595.28;
        const bx = 36;
        const by = 24;
        const bw = Math.max(240, +(pageW - 72).toFixed(2));
        const bh = 54;
        const scale = Math.min(
          140 / Math.max(1, decodedPng.width),
          38 / Math.max(1, decodedPng.height)
        );
        const drawW = +(decodedPng.width * scale).toFixed(2);
        const drawH = +(decodedPng.height * scale).toFixed(2);
        const drawX = +(bx + bw - drawW - 14).toFixed(2);
        const drawY = +(by + (bh - drawH) / 2).toFixed(2);

        streamOps = [
          "q",
          "0.925 0.992 0.961 rg",
          "0.063 0.725 0.506 RG",
          "1 w",
          `${bx} ${by} ${bw} ${bh} re B`,
          "BT",
          `/${fontName} 8 Tf`,
          "0.024 0.373 0.275 rg",
          `1 0 0 1 ${bx + 12} ${by + bh - 15} Tm`,
          `(${escapePdfLiteral(headerLabel)}) Tj`,
          "ET",
          "BT",
          `/${fontName} 7 Tf`,
          "0.016 0.471 0.341 rg",
          `1 0 0 1 ${bx + 12} ${by + 11} Tm`,
          `(${escapePdfLiteral(captionLine)}) Tj`,
          "ET",
          `${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm`,
          `/${sigName} Do`,
          "Q",
        ].join("\n");
      }

      const streamBuf = Buffer.from(streamOps, "latin1");
      const chunks: Buffer[] = [pdfBuf, Buffer.from("\n", "latin1")];
      let cursor = pdfBuf.length + 1;
      const offsets = new Map<number, number>();

      const pushObj = (objNum: number, parts: (string | Buffer)[]) => {
        offsets.set(objNum, cursor);
        const header = Buffer.from(`${objNum} 0 obj\n`, "latin1");
        chunks.push(header);
        cursor += header.length;
        for (const p of parts) {
          const b = typeof p === "string" ? Buffer.from(p, "latin1") : p;
          chunks.push(b);
          cursor += b.length;
        }
        const footer = Buffer.from("\nendobj\n", "latin1");
        chunks.push(footer);
        cursor += footer.length;
      };

      pushObj(smaskObjNum, [
        `<< /Type /XObject /Subtype /Image /Width ${decodedPng.width} /Height ${decodedPng.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${alphaDeflated.length} >>\nstream\n`,
        alphaDeflated,
        "\nendstream",
      ]);

      pushObj(imgObjNum, [
        `<< /Type /XObject /Subtype /Image /Width ${decodedPng.width} /Height ${decodedPng.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${smaskObjNum} 0 R /Filter /FlateDecode /Length ${rgbDeflated.length} >>\nstream\n`,
        rgbDeflated,
        "\nendstream",
      ]);

      pushObj(fontObjNum, [
        `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`,
      ]);

      pushObj(streamObjNum, [
        `<< /Length ${streamBuf.length} >>\nstream\n`,
        streamBuf,
        "\nendstream",
      ]);

      pushObj(targetPage.objNum, [updatedPageDict]);

      const xrefOffset = cursor;
      const pad10 = (n: number) => String(n).padStart(10, "0");
      const xrefLines = [
        "xref",
        `${targetPage.objNum} 1`,
        `${pad10(offsets.get(targetPage.objNum)!)} 00000 n `,
        `${smaskObjNum} 4`,
        `${pad10(offsets.get(smaskObjNum)!)} 00000 n `,
        `${pad10(offsets.get(imgObjNum)!)} 00000 n `,
        `${pad10(offsets.get(fontObjNum)!)} 00000 n `,
        `${pad10(offsets.get(streamObjNum)!)} 00000 n `,
        "trailer",
        `<< /Size ${streamObjNum + 1} /Root ${parsedPdf.rootRef} /Prev ${parsedPdf.prevXrefOffset} >>`,
        "startxref",
        String(xrefOffset),
        "%%EOF\n",
      ].join("\n");

      chunks.push(Buffer.from(xrefLines, "latin1"));
      const finalPdf = Buffer.concat(chunks);
      return {
        fileDataUrl: `data:application/pdf;base64,${finalPdf.toString("base64")}`,
        fileSizeBytes: finalPdf.length,
        mimeType: "application/pdf",
      };
    }
  }

  // Fallback for compressed XRef-stream / indirect-resource external PDFs on macOS
  const quartzPdf = stampViaQuartzFallback(
    pdfBuf,
    sigPngBuf,
    info.slot || null,
    captionLine,
    headerLabel
  );
  if (quartzPdf) {
    return {
      fileDataUrl: `data:application/pdf;base64,${quartzPdf.toString("base64")}`,
      fileSizeBytes: quartzPdf.length,
      mimeType: "application/pdf",
    };
  }

  return null;
}
