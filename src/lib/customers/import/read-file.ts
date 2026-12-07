/**
 * Turn an uploaded CSV / XLSX into rows of text cells. Pure module.
 */

import { CsvTooWideError, decodeText, detectDelimiter, parseCsv, type DetectedEncoding } from "./csv.ts";
import { isBlankRow } from "./normalize.ts";
import { openXlsx, XlsxReadError } from "./xlsx-reader.ts";

import { MAX_IMPORT_COLUMNS, MAX_IMPORT_FILE_BYTES, MAX_IMPORT_ROWS } from "./fields.ts";

export { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_ROWS, columnLetter } from "./fields.ts";
/**
 * Raw records read before giving up. Blank rows don't count toward the
 * 5,000, so allow slack for them, but bound the work a 5 MB file of empty
 * lines can cause.
 */
const MAX_RAW_RECORDS = 20_000;

export type ImportFileKind = "csv" | "xlsx";

export type ImportFileErrorCode =
  | "unsupported_type"
  | "too_large"
  | "too_many_rows"
  | "too_many_columns"
  /** The parser hit its memory or time limit (parse-in-worker.ts). */
  | "too_complex"
  | "empty"
  | "invalid_file"
  | "sheet_not_found";

export class ImportFileError extends Error {
  readonly code: ImportFileErrorCode;
  constructor(code: ImportFileErrorCode) {
    super(code);
    this.code = code;
  }
}

export function detectKind(fileName: string, bytes: Uint8Array): ImportFileKind {
  const lower = fileName.toLowerCase();
  // Full local-file-header signature "PK\x03\x04": the letters "PK" alone
  // are a plausible start for a CSV (a header "PK", a customer "PKF ...").
  const isZip =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;
  if (lower.endsWith(".xlsx")) {
    if (!isZip) throw new ImportFileError("invalid_file");
    return "xlsx";
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv")) {
    if (isZip) throw new ImportFileError("invalid_file");
    return "csv";
  }
  // .xls (BIFF) and everything else.
  throw new ImportFileError("unsupported_type");
}

export interface ReadResult {
  sheetNames: string[];
  sheet: string;
  rows: string[][];
  encoding?: DetectedEncoding;
  delimiter?: string;
}

/** Name we show for a CSV's single "sheet". */
export const CSV_SHEET = "CSV";

export async function readImportFile(
  kind: ImportFileKind,
  bytes: Uint8Array,
  sheet?: string | null,
): Promise<ReadResult> {
  if (bytes.length > MAX_IMPORT_FILE_BYTES) throw new ImportFileError("too_large");
  if (kind === "csv") {
    const { text, encoding } = decodeText(bytes);
    const delimiter = detectDelimiter(text);
    let rows: string[][];
    try {
      rows = parseCsv(text, delimiter, MAX_RAW_RECORDS + 1, MAX_IMPORT_COLUMNS);
    } catch (err) {
      if (err instanceof CsvTooWideError) throw new ImportFileError("too_many_columns");
      throw err;
    }
    if (rows.length > MAX_RAW_RECORDS) throw new ImportFileError("too_many_rows");
    return { sheetNames: [CSV_SHEET], sheet: CSV_SHEET, rows, encoding, delimiter };
  }
  try {
    const wb = await openXlsx(bytes);
    const name = sheet ?? wb.sheetNames[0];
    if (!wb.sheetNames.includes(name)) throw new ImportFileError("sheet_not_found");
    const rows = await wb.readSheet(name, MAX_RAW_RECORDS + 1);
    if (rows.length > MAX_RAW_RECORDS) throw new ImportFileError("too_many_rows");
    return { sheetNames: wb.sheetNames, sheet: name, rows };
  } catch (err) {
    if (err instanceof XlsxReadError) {
      throw new ImportFileError(err.code === "too_large" ? "too_large" : "invalid_file");
    }
    throw err;
  }
}

export interface SplitRows {
  /** Header texts (empty strings when the first row is data). */
  headers: string[];
  data: string[][];
  /** Spreadsheet row number (1-based) of data[0]. */
  firstRowNumber: number;
  columnCount: number;
}

/**
 * Separate the header from the data. Leading blank rows are skipped, so a
 * file that starts with an empty line still finds its header.
 */
export function splitHeader(rows: string[][], hasHeader: boolean): SplitRows {
  let start = 0;
  while (start < rows.length && isBlankRow(rows[start])) start++;
  const columnCount = rows.slice(start).reduce((m, r) => Math.max(m, r.length), 0);
  if (start >= rows.length) throw new ImportFileError("empty");
  if (hasHeader) {
    const headers = Array.from({ length: columnCount }, (_, i) => rows[start][i] ?? "");
    return { headers, data: rows.slice(start + 1), firstRowNumber: start + 2, columnCount };
  }
  return {
    headers: Array.from({ length: columnCount }, () => ""),
    data: rows.slice(start),
    firstRowNumber: start + 1,
    columnCount,
  };
}

/** Throw when the data rows (blank rows excluded) exceed the 5,000 limit. */
export function assertRowLimit(data: readonly (readonly string[])[]): number {
  let n = 0;
  for (const r of data) {
    if (!isBlankRow(r)) n++;
    if (n > MAX_IMPORT_ROWS) throw new ImportFileError("too_many_rows");
  }
  return n;
}
