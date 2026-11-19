/**
 * Quote-aware RFC-4180 CSV parser & serializer utilities + sample CSV downloader.
 */

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        result.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
  }
  result.push(current.trim());
  return result;
}

export function splitCsvRecords(rawText: string): string[] {
  const clean = rawText.replace(/^\uFEFF/, "");
  const lines: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      if (current.trim().length > 0) {
        lines.push(current);
      }
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    lines.push(current);
  }
  return lines;
}

export function parseCsvText(rawText: string): {
  headers: string[];
  rawRows: string[][];
  rows: Record<string, string>[];
} {
  const lines = splitCsvRecords(rawText);
  if (lines.length === 0) {
    return { headers: [], rawRows: [], rows: [] };
  }
  const headers = parseCsvLine(lines[0]);
  const rawRows: string[][] = [];
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => !c)) continue;
    rawRows.push(cols);
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      const h = headers[j];
      if (h) obj[h] = cols[j] ?? "";
    }
    rows.push(obj);
  }
  return { headers, rawRows, rows };
}

export function escapeCsvCell(val: unknown): string {
  if (val === undefined || val === null) return '""';
  const s = String(val);
  return `"${s.replace(/"/g, '""')}"`;
}

export function serializeToCsv(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const bodyLines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(",")
  );
  return [headerLine, ...bodyLines].join("\r\n");
}

export function downloadCsvFile(
  fileName: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): void {
  const csv = "\uFEFF" + serializeToCsv(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.toLowerCase().endsWith(".csv")
    ? fileName
    : `${fileName}.csv`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
