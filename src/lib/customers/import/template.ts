/**
 * The downloadable import template (§11): Hebrew headers, two fictional
 * example rows, and — in the XLSX — tax ID, phone, mobile and zip columns
 * formatted as Text so Excel keeps leading zeros.
 *
 * The XLSX is assembled by hand with jszip. The `xlsx` package's community
 * build does not write cell number formats, so a "Text" column can't be
 * produced with it; a one-sheet workbook is a handful of fixed XML parts.
 */

import JSZip from "jszip";
import { toCsvWithBom } from "./csv.ts";

export const TEMPLATE_HEADERS = [
  "שם לקוח",
  "ח.פ / ע.מ / ת.ז",
  "אימייל",
  "טלפון",
  "נייד",
  "כתובת",
  "עיר",
  "מיקוד",
  "מדינה",
  "איש קשר",
  "הערות",
] as const;

/** Column indexes stored as Text: tax ID, phone, mobile, zip. */
const TEXT_COLUMNS = new Set([1, 3, 4, 7]);
/** Rows pre-formatted as Text, so values typed later keep zeros too. */
const FORMATTED_ROWS = 1000;

/** Fictional data. 516004322 and 000000018 pass the ID checksum. */
export const TEMPLATE_EXAMPLE_ROWS: readonly (readonly string[])[] = [
  ["דוגמה בע\"מ", "516004322", "office@example.co.il", "03-5551234", "050-5551234", "רחוב הדוגמה 1", "תל אביב", "0612345", "ישראל", "ישראל ישראלי", "לקוח לדוגמה, אפשר למחוק"],
  ["Example Ltd", "000000018", "billing@example.com", "02-5559876", "", "1 Sample St", "ירושלים", "9100001", "ישראל", "Dana Example", ""],
];

export const TEMPLATE_BASENAME = "involoops-customers-template";

export function buildTemplateCsv(): Buffer {
  return toCsvWithBom([[...TEMPLATE_HEADERS], ...TEMPLATE_EXAMPLE_ROWS.map((r) => [...r])]);
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function colLetter(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Build an XLSX from rows of text, Text format on the given columns. */
export async function buildTextXlsx(
  rows: readonly (readonly string[])[],
  opts: { sheetName: string; textColumns: ReadonlySet<number>; formattedRows: number; rtl: boolean },
): Promise<Buffer> {
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const height = Math.max(rows.length, opts.formattedRows);
  const sheetRows: string[] = [];
  for (let r = 0; r < height; r++) {
    const cells: string[] = [];
    const row = rows[r] ?? [];
    for (let c = 0; c < width; c++) {
      const ref = `${colLetter(c)}${r + 1}`;
      // Style 1 = Text (numFmtId 49), style 2 = bold header.
      const s = r === 0 && rows.length > 0 ? 2 : opts.textColumns.has(c) ? 1 : 0;
      const v = row[c] ?? "";
      if (v === "") {
        if (s) cells.push(`<c r="${ref}" s="${s}"/>`);
        continue;
      }
      cells.push(`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
    }
    if (cells.length) sheetRows.push(`<row r="${r + 1}">${cells.join("")}</row>`);
  }
  const cols = Array.from({ length: width }, (_, c) => {
    const longest = rows.reduce((m, r) => Math.max(m, (r[c] ?? "").length), 0);
    return `<col min="${c + 1}" max="${c + 1}" width="${Math.min(40, Math.max(12, longest + 4))}" customWidth="1"/>`;
  }).join("");

  const sheet =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"${opts.rtl ? ' rightToLeft="1"' : ""}>` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    (cols ? `<cols>${cols}</cols>` : "") +
    `<sheetData>${sheetRows.join("")}</sheetData></worksheet>`;

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets><sheet name="${esc(opts.sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`,
  );
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts>` +
      `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="3">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
      `<xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>` +
      `</cellXfs>` +
      `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
      `</styleSheet>`,
  );
  zip.file("xl/worksheets/sheet1.xml", sheet);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export function buildTemplateXlsx(): Promise<Buffer> {
  return buildTextXlsx([[...TEMPLATE_HEADERS], ...TEMPLATE_EXAMPLE_ROWS], {
    sheetName: "לקוחות",
    textColumns: TEXT_COLUMNS,
    formattedRows: FORMATTED_ROWS,
    rtl: true,
  });
}
