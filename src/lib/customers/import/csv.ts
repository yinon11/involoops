/**
 * Text decoding and CSV parsing for customer import files.
 *
 * Pure module (Node `Buffer` only; iconv-lite is pure JS).
 */

import iconv from "iconv-lite";
import { csvCell } from "../../spreadsheet-safety.ts";

export type DetectedEncoding = "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" | "windows-1255";

/**
 * Decode a CSV file's bytes.
 *
 * - UTF-8 with or without BOM is the normal case.
 * - UTF-16 (with BOM) is what Excel's "Unicode Text" save produces.
 * - Anything that is not valid UTF-8 is read as Windows-1255, the code page
 *   older Hebrew Excel versions save "CSV" in. Garbled Hebrew is the most
 *   likely failure mode of the whole feature, so we refuse to guess further.
 */
export function decodeText(buf: Uint8Array): { text: string; encoding: DetectedEncoding } {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { text: new TextDecoder("utf-8").decode(buf.subarray(3)), encoding: "utf-8-bom" };
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(buf.subarray(2)), encoding: "utf-16le" };
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return { text: iconv.decode(Buffer.from(buf.subarray(2)), "utf-16be"), encoding: "utf-16be" };
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return { text, encoding: "utf-8" };
  } catch {
    return { text: iconv.decode(Buffer.from(buf), "windows-1255"), encoding: "windows-1255" };
  }
}

const CANDIDATE_DELIMITERS = [",", ";", "\t"] as const;
export type Delimiter = (typeof CANDIDATE_DELIMITERS)[number];

/**
 * Pick the delimiter that splits the first few lines into the same,
 * largest number of fields. Quoted sections are skipped so a comma inside
 * "Tel Aviv, Israel" doesn't vote.
 */
export function detectDelimiter(text: string): Delimiter {
  const sample = text.slice(0, 64 * 1024);
  const lines: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < sample.length && lines.length < 10; i++) {
    const ch = sample[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === "\n" || ch === "\r")) {
      if (cur.trim()) lines.push(cur);
      cur = "";
      continue;
    }
    if (!inQuotes) cur += ch;
  }
  if (cur.trim() && lines.length < 10) lines.push(cur);
  if (lines.length === 0) return ",";

  let best: Delimiter = ",";
  let bestScore = -1;
  for (const d of CANDIDATE_DELIMITERS) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const first = counts[0];
    if (first === 0) continue;
    const consistent = counts.filter((c) => c === first).length;
    // Consistency across lines first, then the number of fields.
    const score = consistent * 1000 + first;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

/**
 * RFC 4180 parser: quoted fields, `""` escapes, delimiters and newlines
 * inside quotes, CRLF / LF / CR line endings. Linear time, no regex.
 *
 * Stops once `maxRows` records are read (the caller passes limit + 1 so it
 * can tell "exactly at the limit" from "over it").
 */
export class CsvTooWideError extends Error {
  constructor() {
    super("too_many_columns");
  }
}

export function parseCsv(
  text: string,
  delimiter: Delimiter,
  maxRows = Infinity,
  maxColumns = Infinity,
): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const endRow = () => {
    row.push(field);
    field = "";
    rows.push(row);
    row = [];
  };

  while (i < n) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = "";
      // A row of millions of empty fields would make every later step
      // (mapping, validation, the failed-rows file) proportionally wider.
      if (row.length >= maxColumns) throw new CsvTooWideError();
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      endRow();
      if (ch === "\r" && text[i + 1] === "\n") i++;
      i++;
      if (rows.length >= maxRows) return rows;
      continue;
    }
    field += ch;
    i++;
  }
  if (field.length > 0 || row.length > 0) endRow();
  return rows;
}

export { escapeFormula } from "../../spreadsheet-safety.ts";

/**
 * Serialise rows to CSV, UTF-8 with BOM so Excel opens Hebrew correctly.
 * Every cell is formula-escaped.
 */
export function toCsvWithBom(rows: readonly (readonly string[])[]): Buffer {
  const body = rows
    .map((r) => r.map((c) => csvCell(c)).join(","))
    .join("\r\n");
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(body + "\r\n", "utf8")]);
}
