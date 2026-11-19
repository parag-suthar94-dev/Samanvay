import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface RentPdfMergeSource {
  id: string;
  title: string;
  category: string;
  billingMonth?: string;
  fileName: string;
  mimeType: string;
  fileData: string;
}

export function dataUrlToBuffer(fileData: string): { buffer: Buffer; mimeType: string } {
  const raw = String(fileData || "").trim();
  const dataUrlMatch = raw.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (dataUrlMatch) {
    return {
      mimeType: dataUrlMatch[1].toLowerCase(),
      buffer: Buffer.from(dataUrlMatch[2], "base64"),
    };
  }

  return {
    mimeType: "application/octet-stream",
    buffer: Buffer.from(raw, "base64"),
  };
}

let cachedQuartzPython: string | null = null;

function resolvePythonExecutable(): string {
  if (cachedQuartzPython) return cachedQuartzPython;
  const candidates = [
    "/usr/local/bin/python3",
    "/opt/homebrew/bin/python3",
    "/Library/Frameworks/Python.framework/Versions/Current/bin/python3",
    "python3",
    "/usr/bin/python3",
  ];
  for (const candidate of candidates) {
    try {
      if (candidate !== "python3" && !fs.existsSync(candidate)) continue;
      execFileSync(candidate, ["-c", "import Quartz"], {
        stdio: "ignore",
        timeout: 3000,
      });
      cachedQuartzPython = candidate;
      return candidate;
    } catch {
      // try next candidate
    }
  }
  return "/usr/local/bin/python3";
}

function getSafeExtension(mimeType: string, fileName: string): string {
  const lowerMime = String(mimeType || "").toLowerCase();
  const lowerName = String(fileName || "").toLowerCase();
  if (lowerMime.includes("pdf") || lowerName.endsWith(".pdf")) return ".pdf";
  if (lowerMime.includes("png") || lowerName.endsWith(".png")) return ".png";
  if (lowerMime.includes("webp") || lowerName.endsWith(".webp")) return ".webp";
  if (lowerMime.includes("gif") || lowerName.endsWith(".gif")) return ".gif";
  if (lowerMime.includes("jpeg") || lowerMime.includes("jpg") || lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return ".jpg";
  }
  return ".bin";
}

const QUARTZ_MERGE_SCRIPT = `
import json
import sys
import Quartz
from Foundation import NSURL, NSDictionary

manifest_path = sys.argv[1]
with open(manifest_path, "r", encoding="utf-8") as fh:
    manifest = json.load(fh)

out_url = NSURL.fileURLWithPath_(manifest["outputPath"])
default_rect = Quartz.CGRectMake(0.0, 0.0, 595.28, 841.89)
ctx = Quartz.CGPDFContextCreateWithURL(out_url, default_rect, None)
if ctx is None:
    raise RuntimeError("Could not initialize CGPDFContext")

margin = 24.0
a4_w = 595.28
a4_h = 841.89
written_pages = 0

for item in manifest["items"]:
    file_path = item["path"]
    is_pdf = bool(item.get("isPdf"))
    file_url = NSURL.fileURLWithPath_(file_path)

    if is_pdf:
        pdf_doc = Quartz.CGPDFDocumentCreateWithURL(file_url)
        if pdf_doc is None:
            raise RuntimeError(f"Invalid PDF document: {item.get('fileName')}")
        num_pages = Quartz.CGPDFDocumentGetNumberOfPages(pdf_doc)
        for page_index in range(1, num_pages + 1):
            page = Quartz.CGPDFDocumentGetPage(pdf_doc, page_index)
            if page is None:
                continue
            media_box = Quartz.CGPDFPageGetBoxRect(page, Quartz.kCGPDFMediaBox)
            if media_box.size.width <= 0 or media_box.size.height <= 0:
                media_box = default_rect
            page_info = NSDictionary.dictionaryWithObject_forKey_(
                Quartz.NSData.dataWithBytes_length_(b"", 0), "Empty"
            ) if False else None
            Quartz.CGPDFContextBeginPage(
                ctx,
                {"MediaBox": Quartz.NSValue.valueWithBytes_objCType_(media_box, b"{CGRect={CGPoint=dd}{CGSize=dd}}")}
                if hasattr(Quartz, "NSValue")
                else None,
            )
            Quartz.CGContextSaveGState(ctx)
            Quartz.CGContextDrawPDFPage(ctx, page)
            Quartz.CGContextRestoreGState(ctx)
            Quartz.CGPDFContextEndPage(ctx)
            written_pages += 1
    else:
        img_src = Quartz.CGImageSourceCreateWithURL(file_url, None)
        if img_src is None:
            raise RuntimeError(f"Unsupported image source: {item.get('fileName')}")
        cg_img = Quartz.CGImageSourceCreateImageAtIndex(img_src, 0, None)
        if cg_img is None:
            raise RuntimeError(f"Could not decode image: {item.get('fileName')}")
        img_w = float(Quartz.CGImageGetWidth(cg_img))
        img_h = float(Quartz.CGImageGetHeight(cg_img))
        if img_w <= 0 or img_h <= 0:
            raise RuntimeError(f"Empty image dimensions: {item.get('fileName')}")

        avail_w = a4_w - (margin * 2.0)
        avail_h = a4_h - (margin * 2.0)
        scale = min(avail_w / img_w, avail_h / img_h)
        draw_w = img_w * scale
        draw_h = img_h * scale
        draw_x = (a4_w - draw_w) / 2.0
        draw_y = (a4_h - draw_h) / 2.0

        Quartz.CGPDFContextBeginPage(ctx, None)
        Quartz.CGContextSaveGState(ctx)
        Quartz.CGContextSetRGBFillColor(ctx, 1.0, 1.0, 1.0, 1.0)
        Quartz.CGContextFillRect(ctx, default_rect)
        Quartz.CGContextDrawImage(
            ctx, Quartz.CGRectMake(draw_x, draw_y, draw_w, draw_h), cg_img
        )
        Quartz.CGContextRestoreGState(ctx)
        Quartz.CGPDFContextEndPage(ctx)
        written_pages += 1

if written_pages == 0:
    raise RuntimeError("No pages could be written to merged PDF")

Quartz.CGPDFContextClose(ctx)
print(json.dumps({"pages": written_pages}))
`;

const QUARTZ_MERGE_SAFE_SCRIPT = `
import json
import sys
import Quartz
from Foundation import NSURL

manifest_path = sys.argv[1]
with open(manifest_path, "r", encoding="utf-8") as fh:
    manifest = json.load(fh)

out_url = NSURL.fileURLWithPath_(manifest["outputPath"])
a4_w = 595.28
a4_h = 841.89
default_rect = Quartz.CGRectMake(0.0, 0.0, a4_w, a4_h)
ctx = Quartz.CGPDFContextCreateWithURL(out_url, default_rect, None)
if ctx is None:
    raise RuntimeError("Could not initialize CGPDFContext")

margin = 24.0
written_pages = 0

for item in manifest["items"]:
    file_path = item["path"]
    is_pdf = bool(item.get("isPdf"))
    file_url = NSURL.fileURLWithPath_(file_path)

    if is_pdf:
        pdf_doc = Quartz.CGPDFDocumentCreateWithURL(file_url)
        if pdf_doc is None:
            raise RuntimeError(f"Invalid PDF document: {item.get('fileName')}")
        num_pages = Quartz.CGPDFDocumentGetNumberOfPages(pdf_doc)
        for page_index in range(1, num_pages + 1):
            page = Quartz.CGPDFDocumentGetPage(pdf_doc, page_index)
            if page is None:
                continue
            transform = Quartz.CGPDFPageGetDrawingTransform(
                page, Quartz.kCGPDFCropBox, default_rect, 0, True
            )

            Quartz.CGPDFContextBeginPage(ctx, None)
            Quartz.CGContextSaveGState(ctx)
            Quartz.CGContextSetRGBFillColor(ctx, 1.0, 1.0, 1.0, 1.0)
            Quartz.CGContextFillRect(ctx, default_rect)
            Quartz.CGContextConcatCTM(ctx, transform)
            Quartz.CGContextDrawPDFPage(ctx, page)
            Quartz.CGContextRestoreGState(ctx)
            Quartz.CGPDFContextEndPage(ctx)
            written_pages += 1
    else:
        img_src = Quartz.CGImageSourceCreateWithURL(file_url, None)
        if img_src is None:
            raise RuntimeError(f"Unsupported image source: {item.get('fileName')}")
        cg_img = Quartz.CGImageSourceCreateImageAtIndex(img_src, 0, None)
        if cg_img is None:
            raise RuntimeError(f"Could not decode image: {item.get('fileName')}")
        img_w = float(Quartz.CGImageGetWidth(cg_img))
        img_h = float(Quartz.CGImageGetHeight(cg_img))
        if img_w <= 0 or img_h <= 0:
            raise RuntimeError(f"Empty image dimensions: {item.get('fileName')}")

        avail_w = a4_w - (margin * 2.0)
        avail_h = a4_h - (margin * 2.0)
        scale = min(avail_w / img_w, avail_h / img_h)
        draw_w = img_w * scale
        draw_h = img_h * scale
        draw_x = (a4_w - draw_w) / 2.0
        draw_y = (a4_h - draw_h) / 2.0

        Quartz.CGPDFContextBeginPage(ctx, None)
        Quartz.CGContextSaveGState(ctx)
        Quartz.CGContextSetRGBFillColor(ctx, 1.0, 1.0, 1.0, 1.0)
        Quartz.CGContextFillRect(ctx, default_rect)
        Quartz.CGContextDrawImage(
            ctx, Quartz.CGRectMake(draw_x, draw_y, draw_w, draw_h), cg_img
        )
        Quartz.CGContextRestoreGState(ctx)
        Quartz.CGPDFContextEndPage(ctx)
        written_pages += 1

if written_pages == 0:
    raise RuntimeError("No pages could be written to merged PDF")

Quartz.CGPDFContextClose(ctx)
print(json.dumps({"pages": written_pages}))
`;

void QUARTZ_MERGE_SCRIPT;

export async function mergeRentDocumentsToPdfBuffer(
  docs: RentPdfMergeSource[]
): Promise<{ buffer: Buffer; pageCount: number }> {
  if (!docs.length) {
    throw new Error("Select at least one document to export as PDF.");
  }

  const decoded = docs.map((doc) => {
    const parsed = dataUrlToBuffer(doc.fileData);
    const mimeType =
      doc.mimeType && doc.mimeType !== "application/octet-stream"
        ? doc.mimeType
        : parsed.mimeType;
    const isPdf =
      mimeType.toLowerCase().includes("pdf") ||
      doc.fileName.toLowerCase().endsWith(".pdf") ||
      parsed.buffer.subarray(0, 5).toString("latin1") === "%PDF-";
    return {
      doc,
      mimeType,
      isPdf,
      buffer: parsed.buffer,
    };
  });

  // Fast path: if exactly 1 document was requested and it is already a valid PDF, return it directly
  if (decoded.length === 1 && decoded[0].isPdf) {
    const buf = decoded[0].buffer;
    const pageMatches = buf.toString("latin1").match(/\/Type\s*\/Page\b/g);
    return {
      buffer: buf,
      pageCount: Math.max(1, pageMatches ? pageMatches.length : 1),
    };
  }

  if (process.platform === "darwin") {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rent-pdf-merge-"));
    try {
      const items: Array<{ path: string; isPdf: boolean; fileName: string }> = [];
      for (let i = 0; i < decoded.length; i += 1) {
        const entry = decoded[i];
        const ext = entry.isPdf ? ".pdf" : getSafeExtension(entry.mimeType, entry.doc.fileName);
        const itemPath = path.join(tmpDir, `doc_${i}${ext}`);
        fs.writeFileSync(itemPath, entry.buffer);
        items.push({
          path: itemPath,
          isPdf: entry.isPdf,
          fileName: entry.doc.fileName,
        });
      }

      const outputPath = path.join(tmpDir, "merged.pdf");
      const manifestPath = path.join(tmpDir, "manifest.json");
      const scriptPath = path.join(tmpDir, "merge_pdf.py");

      fs.writeFileSync(
        manifestPath,
        JSON.stringify({ outputPath, items }),
        "utf-8"
      );
      fs.writeFileSync(scriptPath, QUARTZ_MERGE_SAFE_SCRIPT, "utf-8");

      const py = resolvePythonExecutable();
      const stdout = execFileSync(py, [scriptPath, manifestPath], {
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024,
      });

      const merged = fs.readFileSync(outputPath);
      if (merged.subarray(0, 5).toString("latin1") !== "%PDF-") {
        throw new Error("Generated PDF output did not contain valid %PDF- header.");
      }

      let pageCount = decoded.length;
      try {
        const parsedOut = JSON.parse(stdout.trim());
        if (typeof parsedOut?.pages === "number" && parsedOut.pages > 0) {
          pageCount = parsedOut.pages;
        }
      } catch {
        // ignore JSON parse errors
      }

      return { buffer: merged, pageCount };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  throw new Error(
    "Multi-document PDF merge requires macOS Quartz or selecting a single PDF file."
  );
}
