/**
 * Minimal, read-only XLSX reader for customer import.
 *
 * Why not the `xlsx` package already in package.json? It is pinned at
 * 0.18.5, the last npm release, which has known issues when *parsing*
 * untrusted files (prototype pollution, CVE-2023-30533; ReDoS,
 * CVE-2024-22363). We still use it to *write* exports and the template —
 * those paths never read user input. For reading we only need cell text
 * from one sheet, so this unzips with jszip and scans the few XML parts
 * involved with plain index-based scanning (no regex backtracking, no
 * object keys taken from the file).
 *
 * Every cell comes back as text, the way the user sees it:
 *   - shared / inline strings verbatim;
 *   - numbers in plain notation (512345678, never 5.12E+08);
 *   - numbers formatted with a zero-padding format ("000000000") padded,
 *     so a tax ID typed as a number with that format keeps its zeros;
 *   - dates as YYYY-MM-DD.
 *
 * Legacy .xls (BIFF) is not supported.
 */

import JSZip from "jszip";
import { MAX_IMPORT_COLUMNS } from "./fields.ts";

export class XlsxReadError extends Error {
  readonly code: "invalid_xlsx" | "too_large";
  constructor(code: "invalid_xlsx" | "too_large") {
    super(code);
    this.code = code;
  }
}

/** Uncompressed ceiling across the parts we read: a zip bomb guard. */
const MAX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024;
/** Excel's own cap on a cell's text; longer strings are cut here. */
const MAX_CELL_CHARS = 32_767;
/** Excel's own cap on a number format code. */
const MAX_FORMAT_CODE_CHARS = 255;

export interface XlsxWorkbook {
  sheetNames: string[];
  /** Read a sheet's rows (all cells as text). Stops after `maxRows`. */
  readSheet(name: string, maxRows?: number): Promise<string[][]>;
}

export async function openXlsx(buf: Uint8Array): Promise<XlsxWorkbook> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    throw new XlsxReadError("invalid_xlsx");
  }
  let budget = MAX_UNCOMPRESSED_BYTES;

  async function part(path: string): Promise<string | null> {
    const f = zip.file(path);
    if (!f) return null;
    // Don't trust the size the archive declares: a crafted file can claim
    // a few KB for a part that inflates to gigabytes. Stream the part and
    // stop the moment the real output crosses what's left of the budget,
    // so at most one inflate chunk past the limit is ever held in memory.
    const text = await inflateCapped(f, budget);
    budget -= text.bytes;
    return stripElementPrefixes(text.value);
  }

  const workbookXml = await part("xl/workbook.xml");
  if (!workbookXml) throw new XlsxReadError("invalid_xlsx");
  const relsXml = (await part("xl/_rels/workbook.xml.rels")) ?? "";

  const rels = new Map<string, string>();
  for (const tag of iterTags(relsXml, "Relationship")) {
    const id = attr(tag.open, "Id");
    const target = attr(tag.open, "Target");
    if (id && target) rels.set(id, target);
  }

  const sheets: { name: string; path: string }[] = [];
  for (const tag of iterTags(workbookXml, "sheet")) {
    const name = decodeXml(attr(tag.open, "name") ?? "");
    const rid = attr(tag.open, "r:id") ?? prefixedAttr(tag.open, "id");
    const target = rid ? rels.get(rid) : undefined;
    if (!target) continue;
    const path = target.startsWith("/")
      ? target.slice(1)
      : `xl/${target.replace(/^\.\//, "")}`;
    sheets.push({ name, path });
  }
  if (sheets.length === 0) throw new XlsxReadError("invalid_xlsx");

  let shared: string[] | null = null;
  let styles: StyleInfo | null = null;

  async function loadShared(): Promise<string[]> {
    if (shared) return shared;
    const xml = (await part("xl/sharedStrings.xml")) ?? "";
    shared = [];
    for (const si of iterTags(xml, "si")) shared.push(richText(si.inner));
    return shared;
  }

  async function loadStyles(): Promise<StyleInfo> {
    if (styles) return styles;
    const xml = (await part("xl/styles.xml")) ?? "";
    styles = parseStyles(xml);
    return styles;
  }

  return {
    sheetNames: sheets.map((s) => s.name),
    async readSheet(name, maxRows = Infinity) {
      const sheet = sheets.find((s) => s.name === name);
      if (!sheet) throw new XlsxReadError("invalid_xlsx");
      const xml = await part(sheet.path);
      if (xml === null) throw new XlsxReadError("invalid_xlsx");
      const sst = await loadShared();
      const st = await loadStyles();
      const date1904 = /date1904\s*=\s*"(1|true)"/.test(workbookXml.slice(0, 4096));

      const rows: string[][] = [];
      let lastRowIndex = -1;
      for (const rowTag of iterTags(xml, "row")) {
        if (rows.length >= maxRows) break;
        const rAttr = attr(rowTag.open, "r");
        const rowIndex = rAttr ? Number(rAttr) - 1 : lastRowIndex + 1;
        // Rows missing from the XML are blank rows; keep positions so the
        // "row N" in messages matches what the user sees in Excel.
        while (lastRowIndex + 1 < rowIndex && rows.length < maxRows) {
          rows.push([]);
          lastRowIndex++;
        }
        if (rows.length >= maxRows) break;
        const cells: string[] = [];
        let nextCol = 0;
        for (const c of iterTags(rowTag.inner, "c")) {
          const ref = attr(c.open, "r");
          const col = ref ? columnIndex(ref) : nextCol;
          nextCol = col + 1;
          if (col >= MAX_IMPORT_COLUMNS) continue; // nobody has 500 customer columns
          const value = cellText(c.open, c.inner, sst, st, date1904);
          while (cells.length < col) cells.push("");
          cells[col] = value;
        }
        rows.push(cells);
        lastRowIndex = rowIndex;
      }
      return rows;
    },
  };
}

// ---------------------------------------------------------------------------
// Archive parts

interface StreamHelper {
  on(event: "data", cb: (chunk: Uint8Array) => void): StreamHelper;
  on(event: "end", cb: () => void): StreamHelper;
  on(event: "error", cb: (err: Error) => void): StreamHelper;
  resume(): StreamHelper;
  pause(): StreamHelper;
}

/** Inflate one zip entry as UTF-8, failing once it exceeds `limit` bytes. */
function inflateCapped(file: JSZip.JSZipObject, limit: number): Promise<{ value: string; bytes: number }> {
  return new Promise((resolve, reject) => {
    // `internalStream` is public jszip API (used by `async()` itself) but
    // missing from its type definitions.
    const stream = (file as unknown as { internalStream(t: "uint8array"): StreamHelper }).internalStream(
      "uint8array",
    );
    const decoder = new TextDecoder("utf-8");
    let bytes = 0;
    let value = "";
    let done = false;
    stream
      .on("data", (chunk) => {
        if (done) return;
        bytes += chunk.length;
        if (bytes > limit) {
          done = true;
          stream.pause();
          reject(new XlsxReadError("too_large"));
          return;
        }
        value += decoder.decode(chunk, { stream: true });
      })
      .on("end", () => {
        if (done) return;
        done = true;
        resolve({ value: value + decoder.decode(), bytes });
      })
      .on("error", () => {
        if (done) return;
        done = true;
        reject(new XlsxReadError("invalid_xlsx"));
      })
      .resume();
  });
}

/**
 * Drop namespace prefixes from element names (`<x:row>` → `<row>`), so
 * files written with a prefixed SpreadsheetML namespace (the .NET OpenXML
 * SDK, some ERP exporters) read like Excel's own. Attributes are left as
 * they are. Linear: the match can only start at `<`.
 */
export function stripElementPrefixes(xml: string): string {
  if (xml.indexOf(":") === -1) return xml;
  return xml.replace(/<(\/?)[A-Za-z_][\w.-]*:(?=[A-Za-z_])/g, "<$1");
}

/** An attribute `<any prefix>:<local>`, e.g. the relationship id `r:id`. */
function prefixedAttr(openTag: string, local: string): string | null {
  const m = new RegExp(`\\s[A-Za-z_][\\w.-]*:${local}=(["'])`).exec(openTag);
  if (!m) return null;
  const start = m.index + m[0].length;
  const end = openTag.indexOf(m[1], start);
  return end === -1 ? null : openTag.slice(start, end);
}

// ---------------------------------------------------------------------------
// Cells

type NumFormatKind = { kind: "text" } | { kind: "zeroPad"; width: number } | { kind: "date" } | { kind: "number" };

interface StyleInfo {
  /** cellXfs index → numFmtId */
  xfNumFmt: number[];
  /**
   * numFmtId → how to render a number in that format. Classified once per
   * format here, not once per cell, so a hostile format code costs one scan.
   */
  formatKinds: Map<number, NumFormatKind>;
}

const NUMBER_FORMAT: NumFormatKind = { kind: "number" };

function parseStyles(xml: string): StyleInfo {
  const formatKinds = new Map<number, NumFormatKind>();
  for (const t of iterTags(xml, "numFmt")) {
    const id = Number(attr(t.open, "numFmtId"));
    const code = attr(t.open, "formatCode");
    if (Number.isFinite(id) && code !== null) formatKinds.set(id, classifyFormat(decodeXml(code)));
  }
  const xfNumFmt: number[] = [];
  const cellXfs = firstTag(xml, "cellXfs");
  if (cellXfs) {
    for (const xf of iterTags(cellXfs.inner, "xf")) {
      xfNumFmt.push(Number(attr(xf.open, "numFmtId") ?? "0") || 0);
    }
  }
  return { xfNumFmt, formatKinds };
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);
const TEXT_FORMAT_ID = 49;

function formatKind(fmtId: number, st: StyleInfo): NumFormatKind {
  if (fmtId === TEXT_FORMAT_ID) return { kind: "text" };
  const custom = st.formatKinds.get(fmtId);
  if (custom && custom.kind !== "number") return custom;
  return BUILTIN_DATE_FORMATS.has(fmtId) ? { kind: "date" } : NUMBER_FORMAT;
}

function cellText(
  open: string,
  inner: string,
  sst: string[],
  st: StyleInfo,
  date1904: boolean,
): string {
  const t = attr(open, "t") ?? "n";
  if (t === "inlineStr") {
    const is = firstTag(inner, "is");
    return is ? richText(is.inner) : "";
  }
  const vTag = firstTag(inner, "v");
  const v = vTag ? decodeXml(vTag.inner) : "";
  if (t === "s") return sst[Number(v)] ?? "";
  if (t === "str" || t === "e") return v;
  if (t === "b") return v === "1" ? "TRUE" : v === "0" ? "FALSE" : v;
  if (t === "d") return v.slice(0, 10);
  if (v === "") return "";

  // Numeric cell.
  const s = Number(attr(open, "s") ?? "0") || 0;
  const fmt = formatKind(st.xfNumFmt[s] ?? 0, st);
  if (fmt.kind === "zeroPad") {
    const plain = plainNumber(v);
    return /^\d+$/.test(plain) ? plain.padStart(fmt.width, "0") : plain;
  }
  if (fmt.kind === "date") {
    const serial = Number(v);
    if (Number.isFinite(serial)) return serialToIsoDate(serial, date1904);
  }
  return plainNumber(v);
}

/** Classify a custom number format code. Linear in the code's length. */
export function classifyFormat(code: string): NumFormatKind {
  if (!code || code.length > MAX_FORMAT_CODE_CHARS) return NUMBER_FORMAT;
  if (/^0+$/.test(code)) return { kind: "zeroPad", width: code.length };
  // Skip quoted literals ("abc") and bracketed sections ([Red], [$-409]),
  // then look for date/time letters in what's left.
  // An opener with no closer is a literal character, as in the regex this
  // replaces; once one search fails, later openers of that kind can't close
  // either, so they don't search again (that is what keeps this linear).
  let letters = false;
  let numericOnly = true;
  let quotesClose = true;
  let bracketsClose = true;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if ((ch === '"' && quotesClose) || (ch === "[" && bracketsClose)) {
      const close = code.indexOf(ch === '"' ? '"' : "]", i + 1);
      if (close !== -1) {
        i = close;
        continue;
      }
      if (ch === '"') quotesClose = false;
      else bracketsClose = false;
    }
    if (/[dmyhs]/i.test(ch)) letters = true;
    if (!/[#0.,%\s]/.test(ch)) numericOnly = false;
  }
  return letters && !numericOnly ? { kind: "date" } : NUMBER_FORMAT;
}

function serialToIsoDate(serial: number, date1904: boolean): string {
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const d = new Date(epoch + Math.floor(serial) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/** "5.12345678E+8" → "512345678"; "1.5" stays "1.5". */
export function plainNumber(v: string): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  if (!/e/i.test(v)) return v;
  if (Number.isInteger(n) && Math.abs(n) < Number.MAX_SAFE_INTEGER) return String(Math.trunc(n));
  return n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
}

function columnIndex(ref: string): number {
  let col = 0;
  for (let i = 0; i < ref.length; i++) {
    const code = ref.charCodeAt(i);
    if (code >= 65 && code <= 90) col = col * 26 + (code - 64);
    else if (code >= 97 && code <= 122) col = col * 26 + (code - 96);
    else break;
  }
  return col - 1;
}

/**
 * Concatenate `<t>` runs of an `<si>` / `<is>`, skipping phonetic `<rPh>`.
 * Linear: the next `<rPh` is found once and searched for again only after
 * the scan passes it, and the text stops growing at Excel's cell limit.
 */
function richText(xml: string): string {
  let out = "";
  let pos = 0;
  let rph = xml.indexOf("<rPh");
  while (pos < xml.length && out.length < MAX_CELL_CHARS) {
    if (rph !== -1 && rph < pos) rph = xml.indexOf("<rPh", pos);
    const tIdx = findTagStart(xml, "t", pos);
    if (tIdx === -1) break;
    if (rph !== -1 && rph < tIdx) {
      const end = xml.indexOf("</rPh>", rph);
      if (end === -1) break;
      pos = end + 6;
      continue;
    }
    const gt = xml.indexOf(">", tIdx);
    if (gt === -1) break;
    if (xml[gt - 1] === "/") {
      pos = gt + 1;
      continue;
    }
    const close = xml.indexOf("</t>", gt);
    if (close === -1) break;
    out += decodeXml(xml.slice(gt + 1, close));
    pos = close + 4;
  }
  return out.length > MAX_CELL_CHARS ? out.slice(0, MAX_CELL_CHARS) : out;
}

// ---------------------------------------------------------------------------
// XML scanning helpers. Index-based; each call is linear in its input.

interface Tag {
  open: string;
  inner: string;
}

function findTagStart(xml: string, name: string, from: number): number {
  let i = from;
  while (true) {
    i = xml.indexOf(`<${name}`, i);
    if (i === -1) return -1;
    const next = xml[i + name.length + 1];
    if (next === ">" || next === " " || next === "/" || next === "\t" || next === "\n" || next === "\r") {
      return i;
    }
    i += name.length + 1;
  }
}

function* iterTags(xml: string, name: string): Generator<Tag> {
  let pos = 0;
  while (true) {
    const start = findTagStart(xml, name, pos);
    if (start === -1) return;
    const gt = xml.indexOf(">", start);
    if (gt === -1) return;
    const open = xml.slice(start, gt + 1);
    if (xml[gt - 1] === "/") {
      yield { open, inner: "" };
      pos = gt + 1;
      continue;
    }
    const closeTag = `</${name}>`;
    const close = xml.indexOf(closeTag, gt);
    if (close === -1) return;
    yield { open, inner: xml.slice(gt + 1, close) };
    pos = close + closeTag.length;
  }
}

function firstTag(xml: string, name: string): Tag | null {
  for (const t of iterTags(xml, name)) return t;
  return null;
}

function attr(openTag: string, name: string): string | null {
  let i = 0;
  while (true) {
    i = openTag.indexOf(`${name}=`, i);
    if (i === -1) return null;
    const before = openTag[i - 1];
    if (before !== " " && before !== "\t" && before !== "\n" && before !== "\r") {
      i += name.length;
      continue;
    }
    const q = openTag[i + name.length + 1];
    if (q !== '"' && q !== "'") return null;
    const end = openTag.indexOf(q, i + name.length + 2);
    if (end === -1) return null;
    return openTag.slice(i + name.length + 2, end);
  }
}

function decodeXml(s: string): string {
  if (s.indexOf("&") === -1 && s.indexOf("_x") === -1) return s;
  return s
    .replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/g, (_m, e: string) => {
      if (e === "amp") return "&";
      if (e === "lt") return "<";
      if (e === "gt") return ">";
      if (e === "quot") return '"';
      if (e === "apos") return "'";
      const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/_x([0-9a-fA-F]{4})_/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
}
