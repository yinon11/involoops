/**
 * Writes the customer-import test fixtures (§13 of the requirements).
 *
 *   node scripts/generate-customer-import-fixtures.mts           # small fixtures
 *   node scripts/generate-customer-import-fixtures.mts --large   # also large_5000 / too_large_5001
 *
 * Output: src/lib/customers/import/__fixtures__/. The small ones are
 * committed; the large CSVs are generated on demand (the test suite builds
 * them in memory) so the repo doesn't carry half a megabyte of fake rows.
 * All data is fictional.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import iconv from "iconv-lite";
import JSZip from "jszip";
import { toCsvWithBom } from "../src/lib/customers/import/csv.ts";
import {
  buildTemplateXlsx,
  buildTextXlsx,
  TEMPLATE_HEADERS,
} from "../src/lib/customers/import/template.ts";
import { largeCsv, plainCsv } from "../src/lib/customers/import/test-fixtures.ts";

const OUT = join(import.meta.dirname, "..", "src", "lib", "customers", "import", "__fixtures__");
mkdirSync(OUT, { recursive: true });

const HEBREW_ROWS = [
  ["שם לקוח", "ח.פ", "אימייל", "טלפון", "עיר"],
  ["משה כהן", "000000018", "moshe@example.co.il", "050-1234567", "חיפה"],
  ["שרה לוי בע\"מ", "516004322", "sara@example.co.il", "03-7654321", "באר שבע"],
  ["דוד אברהם", "", "david@example.co.il", "", "אילת"],
];

/** A sheet with numeric cells, some with a zero-pad format, plus text cells. */
async function leadingZerosXlsx(): Promise<Buffer> {
  // Start from the generic writer for the package parts, then swap in a
  // sheet and styles that use numeric cells.
  const base = await buildTextXlsx([["x"]], {
    sheetName: "Sheet1",
    textColumns: new Set(),
    formattedRows: 0,
    rtl: false,
  });
  const zip = await JSZip.loadAsync(base);
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<numFmts count="2"><numFmt numFmtId="164" formatCode="000000000"/><numFmt numFmtId="165" formatCode="0000000"/></numFmts>` +
      `<fonts count="1"><font><sz val="11"/><name val="Arial"/></font></fonts>` +
      `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
      `<borders count="1"><border/></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="4"><xf numFmtId="0" xfId="0"/><xf numFmtId="164" xfId="0" applyNumberFormat="1"/>` +
      `<xf numFmtId="165" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" xfId="0" applyNumberFormat="1"/></cellXfs>` +
      `</styleSheet>`,
  );
  const str = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>` +
      `<row r="1">${str("A1", "Name")}${str("B1", "Tax ID")}${str("C1", "Phone")}${str("D1", "Zip")}</row>` +
      // Numbers with zero-pad formats: tax ID 12345678 shown as 012345678, zip 123456 as 0123456.
      `<row r="2">${str("A2", "Numeric Formatted")}<c r="B2" s="1"><v>12345678</v></c><c r="C2"><v>972501234567</v></c><c r="D2" s="2"><v>123456</v></c></row>` +
      // Text cells (what the template produces).
      `<row r="3">${str("A3", "Text Cells")}<c r="B3" s="3" t="inlineStr"><is><t>012345678</t></is></c><c r="C3" s="3" t="inlineStr"><is><t>0501234567</t></is></c><c r="D3" s="3" t="inlineStr"><is><t>0123456</t></is></c></row>` +
      // A General-format number the way Excel serialises a big value.
      `<row r="4">${str("A4", "Scientific")}<c r="B4"><v>5.12345678E+8</v></c><c r="C4"><v>5.01234567E+8</v></c><c r="D4"><v>7654321</v></c></row>` +
      `</sheetData></worksheet>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

async function main() {
  const large = process.argv.includes("--large");

  // template_valid.xlsx: the template with 3 valid rows.
  const tpl = await buildTextXlsx(
    [
      [...TEMPLATE_HEADERS],
      ["לקוח ראשון", "000000018", "first@example.com", "03-1111111", "", "הרצל 1", "תל אביב", "6100000", "ישראל", "", ""],
      ["לקוח שני", "516004322", "second@example.com", "", "052-2222222", "", "חיפה", "", "", "רונית", ""],
      ["Third Client", "", "third@example.com", "+44 20 7946 0000", "", "10 Downing St", "London", "SW1A 2AA", "United Kingdom", "", "UK customer"],
    ],
    { sheetName: "לקוחות", textColumns: new Set([1, 3, 4, 7]), formattedRows: 50, rtl: true },
  );
  writeFileSync(join(OUT, "template_valid.xlsx"), tpl);
  writeFileSync(join(OUT, "template_empty.xlsx"), await buildTemplateXlsx());

  writeFileSync(join(OUT, "hebrew_win1255.csv"), iconv.encode(plainCsv(HEBREW_ROWS), "windows-1255"));
  writeFileSync(join(OUT, "hebrew_utf8_bom.csv"), toCsvWithBom(HEBREW_ROWS));
  writeFileSync(join(OUT, "hebrew_utf8_nobom.csv"), Buffer.from(plainCsv(HEBREW_ROWS), "utf8"));

  writeFileSync(
    join(OUT, "semicolon_delimited.csv"),
    Buffer.from(
      plainCsv(
        [
          ["Name", "Email", "Address", "Notes"],
          ["Acme; Ltd", "acme@example.com", "1 Main St, Springfield", "line one\nline two"],
          ["Globex", "globex@example.com", "", 'says "hi"'],
        ],
        ";",
      ),
      "utf8",
    ),
  );

  writeFileSync(join(OUT, "leading_zeros.xlsx"), await leadingZerosXlsx());

  writeFileSync(
    join(OUT, "mixed_errors.csv"),
    Buffer.from(
      plainCsv([
        ["שם", "מייל", "ח.פ"],
        ["", "noname@example.com", ""], // 2: missing name → error
        ["Bad Email", "not-an-email", ""], // 3: warning, email blanked
        ["Bad Tax", "badtax@example.com", "123456789"], // 4: checksum warning
        ["Short Tax", "short@example.com", "12345"], // 5: length warning
        ["Dup By Tax A", "a@example.com", "000000018"], // 6: valid
        ["Dup By Tax B", "b@example.com", "000-000-018"], // 7: duplicate of 6 (tax id)
        ["Dup By Email", "A@Example.com", ""], // 8: duplicate of 6 (email)
        ["dup by tax a", "", ""], // 9: duplicate of 6 (name)
        ["", "", ""], // 10: blank, skipped silently
        ["x".repeat(300), "", ""], // 11: name too long → error
      ]),
      "utf8",
    ),
  );

  writeFileSync(
    join(OUT, "csv_injection.csv"),
    Buffer.from(
      plainCsv([
        ["Name", "Email", "Notes"],
        ["", "=HYPERLINK(\"http://evil.example\",\"click\")", "+cmd"],
        ["Fine", "fine@example.com", "@SUM(A1)"],
      ]),
      "utf8",
    ),
  );

  if (large) {
    writeFileSync(join(OUT, "large_5000.csv"), largeCsv(5000));
    writeFileSync(join(OUT, "too_large_5001.csv"), largeCsv(5001));
  }
  console.log(`fixtures written to ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
