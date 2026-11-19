import { inflateRawSync, inflateSync } from "node:zlib";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);

export interface ImportedDocumentResult {
  title: string;
  blocks: string[];
  format: "DOCX" | "DOC" | "PDF" | "RTF" | "HTML" | "TXT";
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Strips executable scripts/handlers while preserving 100% of visual HTML & CSS formatting. */
export function sanitizeRichHtmlBlock(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

/* ============================================================================
 * 1. ZIP READER FOR .DOCX (Pure Node `zlib.inflateRawSync`)
 * ============================================================================ */
function readZipEntries(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minPos = Math.max(0, buf.length - 65558);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Invalid DOCX/ZIP archive.");
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= buf.length; idx++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHdrOffset = buf.readUInt32LE(ptr + 42);
    const fileName = buf
      .subarray(ptr + 46, ptr + 46 + nameLen)
      .toString("utf-8");

    if (
      localHdrOffset + 30 <= buf.length &&
      buf.readUInt32LE(localHdrOffset) === 0x04034b50
    ) {
      const lNameLen = buf.readUInt16LE(localHdrOffset + 26);
      const lExtraLen = buf.readUInt16LE(localHdrOffset + 28);
      const dataStart = localHdrOffset + 30 + lNameLen + lExtraLen;
      const compSlice = buf.subarray(dataStart, dataStart + compSize);
      if (!fileName.endsWith("/")) {
        if (method === 0) {
          entries.set(fileName, Buffer.from(compSlice));
        } else if (method === 8) {
          entries.set(fileName, inflateRawSync(compSlice));
        }
      }
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/* ============================================================================
 * 2. MINIMAL XML AST PARSER FOR OPENXML (.DOCX)
 * ============================================================================ */
interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: Array<XmlNode | string>;
}

function parseXml(xml: string): XmlNode {
  const root: XmlNode = { tag: "ROOT", attrs: {}, children: [] };
  const stack: XmlNode[] = [root];
  const tokenRe =
    /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([A-Za-z0-9_:-]+)\s*>|<([A-Za-z0-9_:-]+)((?:\s+[A-Za-z0-9_:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  const attrRe = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(xml)) !== null) {
    if (m[1] !== undefined) {
      stack[stack.length - 1].children.push(m[1]);
    } else if (m[2] !== undefined) {
      const closeTag = m[2];
      while (stack.length > 1) {
        const popped = stack.pop()!;
        if (popped.tag === closeTag) break;
      }
    } else if (m[3] !== undefined) {
      const tag = m[3];
      const rawAttrs = m[4] || "";
      const selfClose = m[5] === "/";
      const attrs: Record<string, string> = {};
      let am: RegExpExecArray | null;
      attrRe.lastIndex = 0;
      while ((am = attrRe.exec(rawAttrs)) !== null) {
        attrs[am[1]] = decodeXmlEntities(am[2] ?? am[3] ?? "");
      }
      const node: XmlNode = { tag, attrs, children: [] };
      stack[stack.length - 1].children.push(node);
      if (!selfClose) stack.push(node);
    } else if (m[6] !== undefined) {
      const txt = m[6];
      if (txt) {
        stack[stack.length - 1].children.push(decodeXmlEntities(txt));
      }
    }
  }
  return root;
}

function childElements(node: XmlNode | undefined, tag?: string): XmlNode[] {
  if (!node) return [];
  const out: XmlNode[] = [];
  for (const c of node.children) {
    if (typeof c !== "string" && (!tag || c.tag === tag)) out.push(c);
  }
  return out;
}

function firstChild(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  if (!node) return undefined;
  for (const c of node.children) {
    if (typeof c !== "string" && c.tag === tag) return c;
  }
  return undefined;
}

function findDescendants(node: XmlNode | undefined, tag: string): XmlNode[] {
  if (!node) return [];
  const out: XmlNode[] = [];
  const visit = (n: XmlNode) => {
    for (const c of n.children) {
      if (typeof c !== "string") {
        if (c.tag === tag) out.push(c);
        visit(c);
      }
    }
  };
  visit(node);
  return out;
}

function attrVal(node: XmlNode | undefined, key = "w:val"): string | undefined {
  if (!node) return undefined;
  return node.attrs[key];
}

function boolProp(parent: XmlNode | undefined, propTag: string): boolean | undefined {
  const el = firstChild(parent, propTag);
  if (!el) return undefined;
  const v = el.attrs["w:val"];
  if (v === "0" || v === "false" || v === "off" || v === "none") return false;
  return true;
}

const WORD_HIGHLIGHT_HEX: Record<string, string> = {
  yellow: "#fef08a",
  green: "#bbf7d0",
  cyan: "#a5f3fc",
  magenta: "#f5d0fe",
  blue: "#bfdbfe",
  red: "#fecaca",
  darkBlue: "#1e3a8a",
  darkCyan: "#155e75",
  darkGreen: "#166534",
  darkMagenta: "#86198f",
  darkRed: "#991b1b",
  darkYellow: "#ca8a04",
  darkGray: "#9ca3af",
  lightGray: "#e5e7eb",
  black: "#111827",
};

interface RunStyle {
  fontFamily?: string;
  fontSizePt?: number;
  color?: string;
  bgColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  vertAlign?: "superscript" | "subscript";
  caps?: boolean;
}

interface ParaStyle {
  align?: "left" | "center" | "right" | "justify";
  marginTopPt?: number;
  marginBottomPt?: number;
  lineHeight?: number;
  marginLeftPt?: number;
  marginRightPt?: number;
  textIndentPt?: number;
  bgColor?: string;
  borderBottom?: string;
  run: RunStyle;
}

function extractRunStyle(rPr: XmlNode | undefined, base: RunStyle = {}): RunStyle {
  if (!rPr) return { ...base };
  const out: RunStyle = { ...base };
  const rFonts = firstChild(rPr, "w:rFonts");
  const font =
    rFonts?.attrs["w:ascii"] ||
    rFonts?.attrs["w:hAnsi"] ||
    rFonts?.attrs["w:cs"];
  if (font) out.fontFamily = font;

  const sz = attrVal(firstChild(rPr, "w:sz"));
  if (sz && Number.isFinite(Number(sz)) && Number(sz) > 0) {
    out.fontSizePt = Number(sz) / 2;
  }
  const color = attrVal(firstChild(rPr, "w:color"));
  if (color && color !== "auto" && /^[0-9a-fA-F]{6}$/.test(color)) {
    out.color = `#${color}`;
  }
  const hl = attrVal(firstChild(rPr, "w:highlight"));
  if (hl && WORD_HIGHLIGHT_HEX[hl]) {
    out.bgColor = WORD_HIGHLIGHT_HEX[hl];
  }
  const shdFill = firstChild(rPr, "w:shd")?.attrs["w:fill"];
  if (shdFill && shdFill !== "auto" && /^[0-9a-fA-F]{6}$/.test(shdFill)) {
    out.bgColor = `#${shdFill}`;
  }

  const b = boolProp(rPr, "w:b");
  if (b !== undefined) out.bold = b;
  const it = boolProp(rPr, "w:i");
  if (it !== undefined) out.italic = it;
  const strike = boolProp(rPr, "w:strike") ?? boolProp(rPr, "w:dstrike");
  if (strike !== undefined) out.strike = strike;
  const caps = boolProp(rPr, "w:caps");
  if (caps !== undefined) out.caps = caps;

  const uEl = firstChild(rPr, "w:u");
  if (uEl) {
    const uVal = uEl.attrs["w:val"];
    out.underline = uVal !== "none" && uVal !== "0" && uVal !== "false";
  }

  const va = attrVal(firstChild(rPr, "w:vertAlign"));
  if (va === "superscript" || va === "subscript") {
    out.vertAlign = va;
  }
  return out;
}

function extractParaStyle(
  pPr: XmlNode | undefined,
  base: ParaStyle = { run: {} }
): ParaStyle {
  const out: ParaStyle = { ...base, run: { ...base.run } };
  if (!pPr) return out;

  const jc = attrVal(firstChild(pPr, "w:jc"));
  if (jc === "center") out.align = "center";
  else if (jc === "right" || jc === "end") out.align = "right";
  else if (jc === "both" || jc === "distribute") out.align = "justify";
  else if (jc === "left" || jc === "start") out.align = "left";

  const sp = firstChild(pPr, "w:spacing");
  if (sp) {
    if (sp.attrs["w:before"] && Number.isFinite(Number(sp.attrs["w:before"]))) {
      out.marginTopPt = Math.round((Number(sp.attrs["w:before"]) / 20) * 10) / 10;
    }
    if (sp.attrs["w:after"] && Number.isFinite(Number(sp.attrs["w:after"]))) {
      out.marginBottomPt = Math.round((Number(sp.attrs["w:after"]) / 20) * 10) / 10;
    }
    if (sp.attrs["w:line"] && Number.isFinite(Number(sp.attrs["w:line"]))) {
      const rule = sp.attrs["w:lineRule"] || "auto";
      const lv = Number(sp.attrs["w:line"]);
      if (rule === "auto" && lv > 0) {
        out.lineHeight = Math.round((lv / 240) * 100) / 100;
      }
    }
  }

  const ind = firstChild(pPr, "w:ind");
  if (ind) {
    const leftTwips = Number(ind.attrs["w:left"] ?? ind.attrs["w:start"] ?? NaN);
    if (Number.isFinite(leftTwips)) {
      out.marginLeftPt = Math.round((leftTwips / 20) * 10) / 10;
    }
    const rightTwips = Number(ind.attrs["w:right"] ?? ind.attrs["w:end"] ?? NaN);
    if (Number.isFinite(rightTwips)) {
      out.marginRightPt = Math.round((rightTwips / 20) * 10) / 10;
    }
    if (ind.attrs["w:firstLine"] && Number.isFinite(Number(ind.attrs["w:firstLine"]))) {
      out.textIndentPt = Math.round((Number(ind.attrs["w:firstLine"]) / 20) * 10) / 10;
    } else if (ind.attrs["w:hanging"] && Number.isFinite(Number(ind.attrs["w:hanging"]))) {
      out.textIndentPt = -Math.round((Number(ind.attrs["w:hanging"]) / 20) * 10) / 10;
    }
  }

  const shdFill = firstChild(pPr, "w:shd")?.attrs["w:fill"];
  if (shdFill && shdFill !== "auto" && /^[0-9a-fA-F]{6}$/.test(shdFill)) {
    out.bgColor = `#${shdFill}`;
  }

  const pBdrBottom = firstChild(firstChild(pPr, "w:pBdr"), "w:bottom");
  if (pBdrBottom && pBdrBottom.attrs["w:val"] && pBdrBottom.attrs["w:val"] !== "none") {
    const szEighths = Number(pBdrBottom.attrs["w:sz"] || 6);
    const px = Math.max(1, Math.round(szEighths / 6));
    const col =
      pBdrBottom.attrs["w:color"] &&
      pBdrBottom.attrs["w:color"] !== "auto" &&
      /^[0-9a-fA-F]{6}$/.test(pBdrBottom.attrs["w:color"])
        ? `#${pBdrBottom.attrs["w:color"]}`
        : "#334155";
    out.borderBottom = `${px}px solid ${col}`;
  }

  const pRpr = firstChild(pPr, "w:rPr");
  if (pRpr) {
    out.run = extractRunStyle(pRpr, out.run);
  }
  return out;
}

function mimeFromExt(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/png";
}

function parseDocxBuffer(buf: Buffer, fallbackTitle: string): ImportedDocumentResult {
  const zip = readZipEntries(buf);
  const docXml = zip.get("word/document.xml")?.toString("utf-8");
  if (!docXml) {
    throw new Error("word/document.xml not found inside DOCX file.");
  }

  // 1. Relationships (images & hyperlinks)
  const relMedia = new Map<string, string>();
  const relLinks = new Map<string, string>();
  const relsXml = zip.get("word/_rels/document.xml.rels")?.toString("utf-8");
  if (relsXml) {
    const relRoot = parseXml(relsXml);
    for (const rel of findDescendants(relRoot, "Relationship")) {
      const id = rel.attrs["Id"];
      const target = rel.attrs["Target"] || "";
      const type = rel.attrs["Type"] || "";
      if (!id || !target) continue;
      if (type.includes("/hyperlink")) {
        relLinks.set(id, target);
      } else if (type.includes("/image")) {
        const cleanTarget = target.replace(/^\/+/, "");
        const zipKey = cleanTarget.startsWith("word/")
          ? cleanTarget
          : `word/${cleanTarget.replace(/^\.\.\//, "")}`;
        const imgBuf = zip.get(zipKey) || zip.get(`word/${cleanTarget}`);
        if (imgBuf) {
          relMedia.set(
            id,
            `data:${mimeFromExt(zipKey)};base64,${imgBuf.toString("base64")}`
          );
        }
      }
    }
  }

  // 2. Stylesheet (`word/styles.xml`) with inheritance
  let defaultRun: RunStyle = {};
  let defaultPara: ParaStyle = { run: {} };
  const rawStyles = new Map<
    string,
    { type: string; basedOn?: string; pPr?: XmlNode; rPr?: XmlNode }
  >();
  const stylesXml = zip.get("word/styles.xml")?.toString("utf-8");
  if (stylesXml) {
    const stRoot = parseXml(stylesXml);
    const docDefaults = firstChild(firstChild(stRoot, "w:styles"), "w:docDefaults");
    const rPrDef = firstChild(firstChild(docDefaults, "w:rPrDefault"), "w:rPr");
    const pPrDef = firstChild(firstChild(docDefaults, "w:pPrDefault"), "w:pPr");
    defaultRun = extractRunStyle(rPrDef, {});
    defaultPara = extractParaStyle(pPrDef, { run: defaultRun });

    for (const st of findDescendants(stRoot, "w:style")) {
      const id = st.attrs["w:styleId"];
      if (!id) continue;
      rawStyles.set(id, {
        type: st.attrs["w:type"] || "paragraph",
        basedOn: attrVal(firstChild(st, "w:basedOn")),
        pPr: firstChild(st, "w:pPr"),
        rPr: firstChild(st, "w:rPr"),
      });
    }
  }

  const resolvedParaStyles = new Map<string, ParaStyle>();
  const resolvedCharStyles = new Map<string, RunStyle>();

  const resolvePStyle = (styleId?: string, depth = 0): ParaStyle => {
    if (!styleId || depth > 10) return { ...defaultPara, run: { ...defaultPara.run } };
    if (resolvedParaStyles.has(styleId)) return resolvedParaStyles.get(styleId)!;
    const raw = rawStyles.get(styleId);
    if (!raw) return { ...defaultPara, run: { ...defaultPara.run } };
    const parent = resolvePStyle(raw.basedOn, depth + 1);
    const merged = extractParaStyle(raw.pPr, parent);
    if (raw.rPr) {
      merged.run = extractRunStyle(raw.rPr, merged.run);
    }
    resolvedParaStyles.set(styleId, merged);
    return merged;
  };

  const resolveRStyle = (styleId?: string, depth = 0): RunStyle => {
    if (!styleId || depth > 10) return {};
    if (resolvedCharStyles.has(styleId)) return resolvedCharStyles.get(styleId)!;
    const raw = rawStyles.get(styleId);
    if (!raw) return {};
    const parent = resolveRStyle(raw.basedOn, depth + 1);
    const merged = extractRunStyle(raw.rPr, parent);
    resolvedCharStyles.set(styleId, merged);
    return merged;
  };

  // 3. Numbering (`word/numbering.xml`) -> detect bullet vs ordered list
  const numFormatByNumId = new Map<string, Map<string, string>>();
  const numberingXml = zip.get("word/numbering.xml")?.toString("utf-8");
  if (numberingXml) {
    const numRoot = parseXml(numberingXml);
    const abstractMap = new Map<string, Map<string, string>>();
    for (const abs of findDescendants(numRoot, "w:abstractNum")) {
      const absId = abs.attrs["w:abstractNumId"];
      if (!absId) continue;
      const lvlMap = new Map<string, string>();
      for (const lvl of childElements(abs, "w:lvl")) {
        const ilvl = lvl.attrs["w:ilvl"] || "0";
        const fmt = attrVal(firstChild(lvl, "w:numFmt")) || "bullet";
        lvlMap.set(ilvl, fmt);
      }
      abstractMap.set(absId, lvlMap);
    }
    for (const num of findDescendants(numRoot, "w:num")) {
      const numId = num.attrs["w:numId"];
      const absId = attrVal(firstChild(num, "w:abstractNumId"));
      if (numId && absId && abstractMap.has(absId)) {
        numFormatByNumId.set(numId, abstractMap.get(absId)!);
      }
    }
  }

  const renderRunNode = (rNode: XmlNode, paraRunBase: RunStyle): string => {
    const rPr = firstChild(rNode, "w:rPr");
    const rStyleId = attrVal(firstChild(rPr, "w:rStyle"));
    const charStyle = resolveRStyle(rStyleId);
    const rs = extractRunStyle(rPr, { ...paraRunBase, ...charStyle });

    let inner = "";
    for (const child of rNode.children) {
      if (typeof child === "string") continue;
      if (child.tag === "w:t") {
        const text = child.children
          .filter((x): x is string => typeof x === "string")
          .join("");
        inner += escapeHtml(text).replace(/ {2}/g, " &nbsp;");
      } else if (child.tag === "w:tab") {
        inner += "&emsp;";
      } else if (child.tag === "w:br" || child.tag === "w:cr") {
        inner += "<br/>";
      } else if (child.tag === "w:drawing" || child.tag === "w:pict") {
        const blips = [
          ...findDescendants(child, "a:blip"),
          ...findDescendants(child, "v:imagedata"),
        ];
        for (const blip of blips) {
          const rId = blip.attrs["r:embed"] || blip.attrs["r:id"];
          const dataUrl = rId ? relMedia.get(rId) : undefined;
          if (dataUrl) {
            const ext = findDescendants(child, "wp:extent")[0];
            // EMUs -> CSS px (914400 EMU = 1 inch = 96px -> 1 px = 9525 EMU)
            const wPx = ext?.attrs["cx"]
              ? Math.round(Number(ext.attrs["cx"]) / 9525)
              : 0;
            const sizeCss =
              wPx > 0
                ? `width:${Math.min(620, wPx)}px;max-width:100%;height:auto;`
                : `max-width:100%;height:auto;`;
            inner += `<img src="${dataUrl}" alt="" style="${sizeCss}display:inline-block;vertical-align:middle;" />`;
          }
        }
      }
    }
    if (!inner) return "";

    const styles: string[] = [];
    if (rs.fontFamily) styles.push(`font-family:'${rs.fontFamily.replace(/'/g, "")}',sans-serif`);
    if (rs.fontSizePt) styles.push(`font-size:${rs.fontSizePt}pt`);
    if (rs.color) styles.push(`color:${rs.color}`);
    if (rs.bgColor) styles.push(`background-color:${rs.bgColor}`);
    if (rs.bold) styles.push("font-weight:700");
    if (rs.italic) styles.push("font-style:italic");
    if (rs.caps) styles.push("text-transform:uppercase");
    const decs: string[] = [];
    if (rs.underline) decs.push("underline");
    if (rs.strike) decs.push("line-through");
    if (decs.length) styles.push(`text-decoration:${decs.join(" ")}`);

    let html =
      styles.length > 0 ? `<span style="${styles.join(";")}">${inner}</span>` : inner;
    if (rs.vertAlign === "superscript") html = `<sup>${html}</sup>`;
    else if (rs.vertAlign === "subscript") html = `<sub>${html}</sub>`;
    return html;
  };

  const renderParagraphParts = (pNode: XmlNode): {
    html: string;
    listInfo?: { ordered: boolean; level: number; itemHtml: string; styleCss: string };
  } => {
    const pPr = firstChild(pNode, "w:pPr");
    const styleId = attrVal(firstChild(pPr, "w:pStyle"));
    const basePara = resolvePStyle(styleId);
    const ps = extractParaStyle(pPr, basePara);

    let content = "";
    for (const ch of pNode.children) {
      if (typeof ch === "string") continue;
      if (ch.tag === "w:r") {
        content += renderRunNode(ch, ps.run);
      } else if (ch.tag === "w:hyperlink") {
        const rId = ch.attrs["r:id"];
        const href = (rId && relLinks.get(rId)) || "#";
        let linkInner = "";
        for (const sub of childElements(ch, "w:r")) {
          linkInner += renderRunNode(sub, ps.run);
        }
        if (linkInner) {
          content += `<a href="${escapeHtml(href)}" style="color:#2563eb;text-decoration:underline;">${linkInner}</a>`;
        }
      }
    }

    const pCss: string[] = [];
    if (ps.align) pCss.push(`text-align:${ps.align}`);
    pCss.push(`margin-top:${ps.marginTopPt ?? 0}pt`);
    pCss.push(`margin-bottom:${ps.marginBottomPt ?? 6}pt`);
    if (ps.lineHeight) pCss.push(`line-height:${ps.lineHeight}`);
    if (ps.marginLeftPt) pCss.push(`margin-left:${ps.marginLeftPt}pt`);
    if (ps.marginRightPt) pCss.push(`margin-right:${ps.marginRightPt}pt`);
    if (ps.textIndentPt) pCss.push(`text-indent:${ps.textIndentPt}pt`);
    if (ps.bgColor) pCss.push(`background-color:${ps.bgColor};padding:4px 8px;border-radius:4px`);
    if (ps.borderBottom) pCss.push(`border-bottom:${ps.borderBottom};padding-bottom:3px`);
    if (ps.run.fontFamily) pCss.push(`font-family:'${ps.run.fontFamily.replace(/'/g, "")}',sans-serif`);
    if (ps.run.fontSizePt) pCss.push(`font-size:${ps.run.fontSizePt}pt`);
    if (ps.run.color) pCss.push(`color:${ps.run.color}`);

    const numPr = firstChild(pPr, "w:numPr");
    const numId = attrVal(firstChild(numPr, "w:numId"));
    const ilvl = attrVal(firstChild(numPr, "w:ilvl")) || "0";
    if (numId && numId !== "0") {
      const fmt = numFormatByNumId.get(numId)?.get(ilvl) || "bullet";
      const ordered = fmt !== "bullet" && fmt !== "none";
      return {
        html: "",
        listInfo: {
          ordered,
          level: Math.max(0, Math.min(4, Number(ilvl) || 0)),
          itemHtml: content || "&nbsp;",
          styleCss: pCss
            .filter((s) => !s.startsWith("margin-left:") && !s.startsWith("text-indent:"))
            .join(";"),
        },
      };
    }

    return {
      html: `<p style="${pCss.join(";")}">${content || "&nbsp;"}</p>`,
    };
  };

  const renderTable = (tblNode: XmlNode): string => {
    const tblPr = firstChild(tblNode, "w:tblPr");
    const tblBorders = firstChild(tblPr, "w:tblBorders");
    const resolveBorderCss = (bNode: XmlNode | undefined, fallback: string): string => {
      if (!bNode) return fallback;
      const val = bNode.attrs["w:val"];
      if (!val || val === "none" || val === "nil") return "none";
      const sz = Math.max(1, Math.round(Number(bNode.attrs["w:sz"] || 4) / 6));
      const col =
        bNode.attrs["w:color"] &&
        bNode.attrs["w:color"] !== "auto" &&
        /^[0-9a-fA-F]{6}$/.test(bNode.attrs["w:color"])
          ? `#${bNode.attrs["w:color"]}`
          : "#cbd5e1";
      const style = val === "dashed" || val === "dotted" ? val : "solid";
      return `${sz}px ${style} ${col}`;
    };

    const defaultCellBorder = tblBorders
      ? resolveBorderCss(
          firstChild(tblBorders, "w:insideH") || firstChild(tblBorders, "w:top"),
          "1px solid #cbd5e1"
        )
      : "1px solid #cbd5e1";

    const rows = childElements(tblNode, "w:tr");
    const rowsHtml = rows
      .map((tr) => {
        const cells = childElements(tr, "w:tc");
        const cellsHtml = cells
          .map((tc) => {
            const tcPr = firstChild(tc, "w:tcPr");
            // Skip vertically merged continuation cells
            const vMerge = firstChild(tcPr, "w:vMerge");
            if (vMerge && vMerge.attrs["w:val"] !== "restart") {
              return "";
            }
            const colspan = Number(attrVal(firstChild(tcPr, "w:gridSpan")) || 1);
            const shdFill = firstChild(tcPr, "w:shd")?.attrs["w:fill"];
            const vAlign = attrVal(firstChild(tcPr, "w:vAlign"));
            const tcBorders = firstChild(tcPr, "w:tcBorders");

            const tdStyles: string[] = [
              "padding:6px 8px",
              `vertical-align:${
                vAlign === "center" ? "middle" : vAlign === "bottom" ? "bottom" : "top"
              }`,
            ];
            if (tcBorders) {
              for (const side of ["top", "right", "bottom", "left"] as const) {
                const b = firstChild(tcBorders, `w:${side}`);
                tdStyles.push(
                  `border-${side}:${b ? resolveBorderCss(b, defaultCellBorder) : defaultCellBorder}`
                );
              }
            } else {
              tdStyles.push(`border:${defaultCellBorder}`);
            }
            if (shdFill && shdFill !== "auto" && /^[0-9a-fA-F]{6}$/.test(shdFill)) {
              tdStyles.push(`background-color:#${shdFill}`);
            }
            const tcW = firstChild(tcPr, "w:tcW");
            if (tcW?.attrs["w:type"] === "pct" && tcW.attrs["w:w"]) {
              const pct = Math.round((Number(tcW.attrs["w:w"]) / 50) * 10) / 10;
              if (pct > 0 && pct <= 100) tdStyles.push(`width:${pct}%`);
            }

            const innerParts: string[] = [];
            for (const sub of tc.children) {
              if (typeof sub === "string") continue;
              if (sub.tag === "w:p") {
                const pRes = renderParagraphParts(sub);
                innerParts.push(
                  pRes.listInfo
                    ? `<p style="margin:0 0 3pt 12pt;">• ${pRes.listInfo.itemHtml}</p>`
                    : pRes.html
                );
              } else if (sub.tag === "w:tbl") {
                innerParts.push(renderTable(sub));
              }
            }

            return `<td${colspan > 1 ? ` colspan="${colspan}"` : ""} style="${tdStyles.join(
              ";"
            )}">${innerParts.join("") || "&nbsp;"}</td>`;
          })
          .join("");
        return `<tr>${cellsHtml}</tr>`;
      })
      .join("");

    return `<table style="width:100%;border-collapse:collapse;margin:6pt 0 10pt 0;"><tbody>${rowsHtml}</tbody></table>`;
  };

  const docRoot = parseXml(docXml);
  const bodyNode = firstChild(firstChild(docRoot, "w:document"), "w:body");
  const blocks: string[] = [];

  let pendingList: {
    ordered: boolean;
    items: Array<{ level: number; itemHtml: string; styleCss: string }>;
  } | null = null;

  const flushList = () => {
    if (!pendingList || pendingList.items.length === 0) {
      pendingList = null;
      return;
    }
    const tag = pendingList.ordered ? "ol" : "ul";
    const listType = pendingList.ordered ? "decimal" : "disc";
    const lis = pendingList.items
      .map(
        (it) =>
          `<li style="margin-left:${it.level * 18}pt;${it.styleCss}">${it.itemHtml}</li>`
      )
      .join("");
    blocks.push(
      `<${tag} style="list-style-type:${listType};padding-left:20pt;margin:4pt 0 8pt 0;">${lis}</${tag}>`
    );
    pendingList = null;
  };

  for (const child of bodyNode?.children || []) {
    if (typeof child === "string") continue;
    if (child.tag === "w:p") {
      const pRes = renderParagraphParts(child);
      if (pRes.listInfo) {
        if (!pendingList || pendingList.ordered !== pRes.listInfo.ordered) {
          flushList();
          pendingList = { ordered: pRes.listInfo.ordered, items: [] };
        }
        pendingList.items.push(pRes.listInfo);
      } else {
        flushList();
        blocks.push(sanitizeRichHtmlBlock(pRes.html));
      }
    } else if (child.tag === "w:tbl") {
      flushList();
      blocks.push(sanitizeRichHtmlBlock(renderTable(child)));
    }
  }
  flushList();

  return {
    title: fallbackTitle,
    blocks: blocks.length > 0 ? blocks : [`<p>&nbsp;</p>`],
    format: "DOCX",
  };
}

/* ============================================================================
 * 3. INLINE COCOA / HTML <style> CLASS RULES INTO SELF-CONTAINED BLOCKS
 * ============================================================================ */
function inlineCssClassesAndSplitBlocks(rawHtml: string): string[] {
  const classStyles = new Map<string, string>();
  const tagClassStyles = new Map<string, string>();

  const styleMatches = rawHtml.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || [];
  for (const sm of styleMatches) {
    const cssText = sm.replace(/<\/?style[^>]*>/gi, "");
    const ruleRe = /([a-zA-Z0-9_.*#,\s-]+)\{([^}]*)\}/g;
    let rm: RegExpExecArray | null;
    while ((rm = ruleRe.exec(cssText)) !== null) {
      const selectors = rm[1].split(",").map((s) => s.trim());
      const decl = rm[2].trim().replace(/\s+/g, " ");
      for (const sel of selectors) {
        const tagCls = sel.match(/^([a-zA-Z0-9]+)\.([a-zA-Z0-9_-]+)$/);
        if (tagCls) {
          tagClassStyles.set(`${tagCls[1].toLowerCase()}.${tagCls[2]}`, decl);
        } else if (sel.startsWith(".")) {
          classStyles.set(sel.slice(1), decl);
        }
      }
    }
  }

  const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let bodyHtml = bodyMatch ? bodyMatch[1] : rawHtml;

  // Inline class declarations onto tags
  bodyHtml = bodyHtml.replace(
    /<([a-zA-Z0-9]+)([^>]*?)>/g,
    (full, tagName: string, attrsStr: string) => {
      const clsMatch = attrsStr.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      if (!clsMatch) return full;
      const clsNames = (clsMatch[1] ?? clsMatch[2] ?? "")
        .split(/\s+/)
        .filter(Boolean);
      const extraCss: string[] = [];
      for (const cn of clsNames) {
        const tc = tagClassStyles.get(`${tagName.toLowerCase()}.${cn}`);
        if (tc) extraCss.push(tc);
        const cOnly = classStyles.get(cn);
        if (cOnly) extraCss.push(cOnly);
      }
      if (extraCss.length === 0) return full;
      const existingStyleMatch = attrsStr.match(
        /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i
      );
      const mergedCss = [
        ...extraCss,
        existingStyleMatch ? existingStyleMatch[1] ?? existingStyleMatch[2] : "",
      ]
        .filter(Boolean)
        .join(";");
      const cleanedAttrs = attrsStr
        .replace(/\bclass\s*=\s*(?:"[^"]*"|'[^']*')/i, "")
        .replace(/\bstyle\s*=\s*(?:"[^"]*"|'[^']*')/i, "");
      return `<${tagName}${cleanedAttrs} style="${mergedCss}">`;
    }
  );

  return splitTopLevelHtmlBlocks(bodyHtml);
}

export function splitTopLevelHtmlBlocks(bodyHtml: string): string[] {
  const blocks: string[] = [];
  const trimmed = bodyHtml.trim();
  if (!trimmed) return [];

  // Match top-level block elements (`p`, `div`, `table`, `ul`, `ol`, `h1`..`h6`, `blockquote`, `pre`, `hr`)
  const blockTagRe =
    /<(p|div|table|ul|ol|h[1-6]|blockquote|pre)\b[^>]*>[\s\S]*?<\/\1>|<hr\b[^>]*\/?>|<img\b[^>]*\/?>/gi;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = blockTagRe.exec(trimmed)) !== null) {
    const before = trimmed.slice(lastIdx, m.index).trim();
    if (before) {
      blocks.push(sanitizeRichHtmlBlock(`<div>${before}</div>`));
    }
    blocks.push(sanitizeRichHtmlBlock(m[0]));
    lastIdx = m.index + m[0].length;
  }
  const tail = trimmed.slice(lastIdx).trim();
  if (tail) {
    blocks.push(sanitizeRichHtmlBlock(`<div>${tail}</div>`));
  }
  return blocks;
}

/* ============================================================================
 * 4. LEGACY .DOC / .RTF CONVERTER (`textutil` + Pure-JS Fallback)
 * ============================================================================ */
async function parseDocOrRtfBuffer(
  buf: Buffer,
  ext: string,
  fallbackTitle: string
): Promise<ImportedDocumentResult> {
  const tmpPath = path.join(
    os.tmpdir(),
    `opspulse_import_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`
  );
  try {
    await fs.writeFile(tmpPath, buf);
    const { stdout } = await execFileAsync(
      "/usr/bin/textutil",
      ["-convert", "html", "-stdout", tmpPath],
      { maxBuffer: 25 * 1024 * 1024 }
    );
    const blocks = inlineCssClassesAndSplitBlocks(stdout);
    if (blocks.length > 0) {
      return {
        title: fallbackTitle,
        blocks,
        format: ext === ".rtf" ? "RTF" : "DOC",
      };
    }
  } catch {
    // Fallback: extract readable text runs
  } finally {
    await fs.unlink(tmpPath).catch(() => {});
  }

  const rawText = buf
    .toString("latin1")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, " ")
    .replace(/\s{3,}/g, "\n");
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);
  return {
    title: fallbackTitle,
    blocks:
      lines.length > 0
        ? lines.map((l) => `<p style="margin:0 0 6pt 0;">${escapeHtml(l)}</p>`)
        : [`<p>&nbsp;</p>`],
    format: ext === ".rtf" ? "RTF" : "DOC",
  };
}

/* ============================================================================
 * 5. PDF HIGH-FIDELITY IMPORTER (macOS Quartz/AppKit + Pure-Node Fallback)
 * ============================================================================ */
const PYTHON_PDF_EXTRACTOR = `
import sys, json, base64, html
import Quartz, AppKit, Foundation

pdf_path = sys.argv[1]
url = Foundation.NSURL.fileURLWithPath_(pdf_path)
doc = Quartz.PDFDocument.alloc().initWithURL_(url)
if not doc:
    print(json.dumps({"blocks": []}))
    sys.exit(0)

blocks = []

def ns_color_to_hex(col):
    if not col:
        return None
    try:
        rgb = col.colorUsingColorSpace_(AppKit.NSColorSpace.sRGBColorSpace())
        if not rgb:
            return None
        r = int(round(rgb.redComponent() * 255))
        g = int(round(rgb.greenComponent() * 255))
        b = int(round(rgb.blueComponent() * 255))
        return f"#{r:02x}{g:02x}{b:02x}"
    except Exception:
        return None

def render_page_png(page):
    bounds = page.boundsForBox_(Quartz.kPDFDisplayBoxMediaBox)
    scale = 2.0
    w = max(1, int(bounds.size.width * scale))
    h = max(1, int(bounds.size.height * scale))
    rep = AppKit.NSBitmapImageRep.alloc().initWithBitmapDataPlanes_pixelsWide_pixelsHigh_bitsPerSample_samplesPerPixel_hasAlpha_isPlanar_colorSpaceName_bytesPerRow_bitsPerPixel_(
        None, w, h, 8, 4, True, False, AppKit.NSCalibratedRGBColorSpace, 0, 0
    )
    ctx = AppKit.NSGraphicsContext.graphicsContextWithBitmapImageRep_(rep)
    AppKit.NSGraphicsContext.saveGraphicsState()
    AppKit.NSGraphicsContext.setCurrentContext_(ctx)
    AppKit.NSColor.whiteColor().set()
    Foundation.NSRectFill(Foundation.NSMakeRect(0, 0, w, h))
    cg = ctx.CGContext()
    Quartz.CGContextScaleCTM(cg, scale, scale)
    page.drawWithBox_toContext_(Quartz.kPDFDisplayBoxMediaBox, cg)
    AppKit.NSGraphicsContext.restoreGraphicsState()
    png = rep.representationUsingType_properties_(AppKit.NSBitmapImageFileTypePNG, {})
    b64 = base64.b64encode(bytes(png)).decode("ascii")
    return f'<div style="margin:0 0 8pt 0;"><img src="data:image/png;base64,{b64}" style="width:100%;height:auto;display:block;" /></div>'

for p_idx in range(doc.pageCount()):
    page = doc.pageAtIndex_(p_idx)
    if not page:
        continue
    attr_str = page.attributedString()
    raw_txt = page.string() or ""
    if not attr_str or len(raw_txt.strip()) == 0:
        blocks.append(render_page_png(page))
        continue

    media = page.boundsForBox_(Quartz.kPDFDisplayBoxMediaBox)
    page_w = float(media.size.width) if media.size.width > 0 else 595.0
    full_str = attr_str.string()
    total_len = attr_str.length()

    # Split into lines with character offsets so we preserve exact alignment, indent, spacing & runs
    lines = []
    pos = 0
    for line_str in full_str.split("\\n"):
        ln_len = len(line_str)
        if ln_len > 0 and pos + ln_len <= total_len:
            sel = page.selectionForRange_(Foundation.NSMakeRange(pos, ln_len))
            b = sel.boundsForPage_(page) if sel else Foundation.NSMakeRect(50, 0, 100, 12)
            # Build styled HTML runs for this line
            run_html = []
            idx = pos
            end = pos + ln_len
            while idx < end:
                attrs, eff_range = attr_str.attributesAtIndex_effectiveRange_(idx, None)
                seg_end = min(end, eff_range.location + eff_range.length)
                seg_text = full_str[idx:seg_end]
                esc = html.escape(seg_text).replace("  ", " &nbsp;")
                css = []
                font = attrs.get(AppKit.NSFontAttributeName)
                if font:
                    fam = font.familyName() or font.fontName() or ""
                    fname = (font.fontName() or "").lower()
                    pt = round(float(font.pointSize()), 1)
                    if fam:
                        css.append(f"font-family:'{fam}',sans-serif")
                    if pt > 0:
                        css.append(f"font-size:{pt}pt")
                    traits = AppKit.NSFontManager.sharedFontManager().traitsOfFont_(font)
                    fd = font.fontDescriptor()
                    tdict = (fd.objectForKey_(AppKit.NSFontTraitsAttribute) or {}) if fd else {}
                    wt = float(tdict.get(AppKit.NSFontWeightTrait, 0.0) or 0.0)
                    if (traits & AppKit.NSBoldFontMask) or wt >= 0.23 or "bold" in fname or "semibold" in fname or "demi" in fname or "black" in fname or "heavy" in fname:
                        css.append("font-weight:700")
                    if (traits & AppKit.NSItalicFontMask) or "italic" in fname or "oblique" in fname:
                        css.append("font-style:italic")
                fg = ns_color_to_hex(attrs.get(AppKit.NSForegroundColorAttributeName))
                if fg and fg != "#000000":
                    css.append(f"color:{fg}")
                bg = ns_color_to_hex(attrs.get(AppKit.NSBackgroundColorAttributeName))
                if bg and bg != "#ffffff":
                    css.append(f"background-color:{bg}")
                ul = attrs.get(AppKit.NSUnderlineStyleAttributeName)
                if ul and int(ul) != 0:
                    css.append("text-decoration:underline")
                if css:
                    run_html.append(f'<span style="{";".join(css)}">{esc}</span>')
                else:
                    run_html.append(esc)
                idx = seg_end

            lines.append({
                "text": line_str,
                "html": "".join(run_html),
                "x": float(b.origin.x),
                "y": float(b.origin.y),
                "w": float(b.size.width),
                "h": max(10.0, float(b.size.height)),
            })
        pos += ln_len + 1

    if not lines:
        continue

    left_margin = min(l["x"] for l in lines if l["text"].strip())
    right_edge = max(l["x"] + l["w"] for l in lines if l["text"].strip())
    usable_w = max(180.0, right_edge - left_margin)

    # Group consecutive wrapped body lines into paragraphs while keeping headings/aligned/spaced lines separate
    i = 0
    while i < len(lines):
        cur = lines[i]
        if not cur["text"].strip():
            i += 1
            continue
        cx_center = cur["x"] + cur["w"] / 2.0
        centered = abs(cx_center - page_w / 2.0) < 28.0 and (cur["x"] - left_margin) > 28.0
        right_aligned = (right_edge - (cur["x"] + cur["w"])) < 18.0 and (cur["x"] - left_margin) > 120.0
        align = "center" if centered else ("right" if right_aligned else "left")
        indent_pt = 0.0 if align != "left" else max(0.0, round(cur["x"] - left_margin, 1))

        para_html = [cur["html"]]
        last_y = cur["y"]
        last_h = cur["h"]
        j = i + 1
        while j < len(lines) and align == "left":
            nxt = lines[j]
            if not nxt["text"].strip():
                break
            gap_y = last_y - (nxt["y"] + nxt["h"])
            nxt_center = abs((nxt["x"] + nxt["w"] / 2.0) - page_w / 2.0) < 28.0 and (nxt["x"] - left_margin) > 28.0
            nxt_indent = abs((nxt["x"] - left_margin) - indent_pt)
            # Same paragraph if vertical gap is normal line-spacing and previous line reached near right margin
            prev_line = lines[j - 1]
            prev_fill = (prev_line["x"] + prev_line["w"] - left_margin) / usable_w
            if 0 <= gap_y <= last_h * 0.85 and not nxt_center and nxt_indent < 18.0 and prev_fill > 0.72:
                para_html.append(nxt["html"])
                last_y = nxt["y"]
                last_h = nxt["h"]
                j += 1
            else:
                break

        mb_pt = 6.0
        if j < len(lines):
            gap_after = last_y - (lines[j]["y"] + lines[j]["h"])
            if gap_after > last_h * 0.6:
                mb_pt = min(22.0, max(6.0, round(gap_after * 0.65, 1)))

        p_styles = [f"text-align:{align}", f"margin:0 0 {mb_pt}pt 0", "line-height:1.45"]
        if indent_pt >= 12.0:
            p_styles.append(f"margin-left:{indent_pt}pt")
        blocks.append(f'<p style="{";".join(p_styles)}">{" ".join(para_html)}</p>')
        i = j

print(json.dumps({"blocks": blocks}))
`;

function fallbackExtractPdfTextPureNode(buf: Buffer): string[] {
  const raw = buf.toString("latin1");
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const collectedLines: string[] = [];
  let m: RegExpExecArray | null;

  const extractTjFromOps = (ops: string) => {
    const btBlocks = ops.match(/BT[\s\S]*?ET/g) || [ops];
    for (const bt of btBlocks) {
      const parts: string[] = [];
      const strRe = /\((?:\\.|[^\\)])*\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
      let sm: RegExpExecArray | null;
      while ((sm = strRe.exec(bt)) !== null) {
        const chunk = sm[0];
        const litRe = /\((?:\\.|[^\\)])*\)/g;
        let lm: RegExpExecArray | null;
        while ((lm = litRe.exec(chunk)) !== null) {
          const inner = lm[0]
            .slice(1, -1)
            .replace(/\\n/g, "\n")
            .replace(/\\r/g, "")
            .replace(/\\t/g, " ")
            .replace(/\\\(/g, "(")
            .replace(/\\\)/g, ")")
            .replace(/\\\\/g, "\\");
          parts.push(inner);
        }
      }
      const joined = parts.join("").trim();
      if (joined) collectedLines.push(joined);
    }
  };

  while ((m = streamRe.exec(raw)) !== null) {
    const startOffset = m.index + m[0].indexOf("\n") + 1;
    const endOffset = m.index + m[0].lastIndexOf("endstream");
    const slice = buf.subarray(startOffset, endOffset).subarray(
      0,
      Math.max(0, endOffset - startOffset)
    );
    const trimmedSlice =
      slice[slice.length - 1] === 0x0a
        ? slice[slice.length - 2] === 0x0d
          ? slice.subarray(0, slice.length - 2)
          : slice.subarray(0, slice.length - 1)
        : slice;
    try {
      const inflated = inflateSync(trimmedSlice).toString("latin1");
      extractTjFromOps(inflated);
    } catch {
      extractTjFromOps(trimmedSlice.toString("latin1"));
    }
  }

  return collectedLines.map(
    (line) => `<p style="margin:0 0 6pt 0;">${escapeHtml(line)}</p>`
  );
}

async function parsePdfBuffer(
  buf: Buffer,
  fallbackTitle: string
): Promise<ImportedDocumentResult> {
  const tmpPath = path.join(
    os.tmpdir(),
    `opspulse_pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`
  );
  try {
    await fs.writeFile(tmpPath, buf);
    const pyCandidates = ["/usr/local/bin/python3", "/usr/bin/python3", "python3"];
    for (const pyBin of pyCandidates) {
      try {
        const { stdout } = await execFileAsync(
          pyBin,
          ["-c", PYTHON_PDF_EXTRACTOR, tmpPath],
          { maxBuffer: 35 * 1024 * 1024 }
        );
        const parsed = JSON.parse(stdout.trim());
        if (Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
          return {
            title: fallbackTitle,
            blocks: parsed.blocks.map((b: string) => sanitizeRichHtmlBlock(b)),
            format: "PDF",
          };
        }
      } catch {
        // Try next python binary or pure-Node fallback
      }
    }
  } finally {
    await fs.unlink(tmpPath).catch(() => {});
  }

  const fallbackBlocks = fallbackExtractPdfTextPureNode(buf);
  return {
    title: fallbackTitle,
    blocks: fallbackBlocks.length > 0 ? fallbackBlocks : [`<p>&nbsp;</p>`],
    format: "PDF",
  };
}

/* ============================================================================
 * 6. UNIFIED ENTRYPOINT FOR UPLOADED FILES
 * ============================================================================ */
export async function importDocumentToHtmlBlocks(
  buf: Buffer,
  fileName: string,
  mimeType = ""
): Promise<ImportedDocumentResult> {
  const ext = path.extname(fileName || "").toLowerCase();
  const baseTitle =
    fileName.replace(/\.[^.]+$/, "").trim() || "Imported Document";

  if (
    ext === ".docx" ||
    mimeType.includes(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) ||
    (buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50 && ext !== ".zip")
  ) {
    return parseDocxBuffer(buf, baseTitle);
  }

  if (ext === ".pdf" || mimeType === "application/pdf" || buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return parsePdfBuffer(buf, baseTitle);
  }

  if (ext === ".doc" || ext === ".rtf" || mimeType === "application/msword" || mimeType.includes("rtf")) {
    return parseDocOrRtfBuffer(buf, ext || ".doc", baseTitle);
  }

  if (ext === ".html" || ext === ".htm" || mimeType === "text/html") {
    const blocks = inlineCssClassesAndSplitBlocks(buf.toString("utf-8"));
    return {
      title: baseTitle,
      blocks: blocks.length > 0 ? blocks : [`<p>&nbsp;</p>`],
      format: "HTML",
    };
  }

  // Plain text (.txt or fallback) preserving line breaks & blank lines
  const text = buf.toString("utf-8");
  const paragraphs = text.split(/\r?\n\r?\n/);
  const blocks = paragraphs
    .map((p) => {
      const inner = escapeHtml(p)
        .replace(/\r?\n/g, "<br/>")
        .replace(/ {2}/g, " &nbsp;");
      return `<p style="margin:0 0 8pt 0;">${inner || "&nbsp;"}</p>`;
    })
    .filter(Boolean);

  return {
    title: baseTitle,
    blocks: blocks.length > 0 ? blocks : [`<p>&nbsp;</p>`],
    format: "TXT",
  };
}
