/**
 * Customer import: parser, normalisation, checksum, mapping and dedupe.
 *
 *   npm run test:customer-import
 *
 * Fixtures: src/lib/customers/import/__fixtures__ (regenerate with
 * `node scripts/generate-customer-import-fixtures.mts`).
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { escapeFormula, parseCsv, detectDelimiter, decodeText, toCsvWithBom } from "./csv.ts";
import { classifyFormat } from "./xlsx-reader.ts";
import { checkMapping, matchHeader, normalizeHeader, suggestMapping } from "./fields.ts";
import {
  checkTaxId,
  cleanCell,
  isValidIsraeliId,
  normalizePhone,
  normalizeTaxId,
  splitEmails,
} from "./normalize.ts";
import {
  assertRowLimit,
  detectKind,
  ImportFileError,
  readImportFile,
  splitHeader,
} from "./read-file.ts";
import { buildTemplateCsv, buildTemplateXlsx, TEMPLATE_HEADERS } from "./template.ts";
import { validateRows, type ExistingCustomer } from "./validate.ts";
import { failedRowsCsv } from "./failed-rows.ts";
import { DedupeIndex } from "../dedupe.ts";
import { largeCsv } from "./test-fixtures.ts";

const FIX = join(import.meta.dirname, "__fixtures__");
const fixture = (name: string) => new Uint8Array(readFileSync(join(FIX, name)));

async function load(name: string, hasHeader = true) {
  const bytes = fixture(name);
  const kind = detectKind(name, bytes);
  const read = await readImportFile(kind, bytes);
  const split = splitHeader(read.rows, hasHeader);
  return { read, split, mapping: suggestMapping(split.headers) };
}

function validate(
  split: ReturnType<typeof splitHeader>,
  mapping: ReturnType<typeof suggestMapping>,
  existing: ExistingCustomer[] = [],
) {
  return validateRows(split.data, mapping, { locale: "he", firstRowNumber: split.firstRowNumber }, existing);
}

// ---------------------------------------------------------------- encoding

for (const name of ["hebrew_win1255.csv", "hebrew_utf8_bom.csv", "hebrew_utf8_nobom.csv"]) {
  test(`encoding: ${name} decodes Hebrew correctly`, async () => {
    const { read, split, mapping } = await load(name);
    assert.deepEqual(split.headers, ["שם לקוח", "ח.פ", "אימייל", "טלפון", "עיר"]);
    assert.equal(read.rows[1][0], "משה כהן");
    assert.equal(read.rows[2][0], 'שרה לוי בע"מ');
    const { counts, results } = validate(split, mapping);
    assert.equal(counts.total, 3);
    assert.equal(counts.errors, 0);
    assert.equal(results[0].customer?.taxId, "000000018");
    assert.equal(results[0].customer?.address, "חיפה");
  });
}

test("encoding: detection labels", () => {
  assert.equal(decodeText(fixture("hebrew_win1255.csv")).encoding, "windows-1255");
  assert.equal(decodeText(fixture("hebrew_utf8_bom.csv")).encoding, "utf-8-bom");
  assert.equal(decodeText(fixture("hebrew_utf8_nobom.csv")).encoding, "utf-8");
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("שם\tמייל\r\n", "utf16le")]);
  const d = decodeText(utf16);
  assert.equal(d.encoding, "utf-16le");
  assert.equal(d.text, "שם\tמייל\r\n");
});

// ---------------------------------------------------------------- CSV

test("csv: semicolon delimiter, quoted fields, embedded newline", async () => {
  const { read, split } = await load("semicolon_delimited.csv");
  assert.equal(read.delimiter, ";");
  assert.equal(split.data[0][0], "Acme; Ltd");
  assert.equal(split.data[0][2], "1 Main St, Springfield");
  assert.equal(split.data[0][3], "line one\nline two");
  assert.equal(split.data[1][3], 'says "hi"');
});

test("csv: tab delimiter and CR line endings", () => {
  assert.equal(detectDelimiter("a\tb\tc\n1\t2\t3\n"), "\t");
  assert.deepEqual(parseCsv("a,b\r1,2\r", ","), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv('a,"b,c"\n', ","), [["a", "b,c"]]);
});

test("csv: comma in quotes doesn't vote for the delimiter", () => {
  assert.equal(detectDelimiter('"Tel Aviv, Israel";x\n"Haifa, Israel";y\n'), ";");
});

// ---------------------------------------------------------------- XLSX

test("xlsx: leading zeros kept, no scientific notation", async () => {
  const { read } = await load("leading_zeros.xlsx");
  const [, formatted, text, sci] = read.rows;
  assert.deepEqual(formatted.slice(1), ["012345678", "972501234567", "0123456"]);
  assert.deepEqual(text.slice(1), ["012345678", "0501234567", "0123456"]);
  assert.deepEqual(sci.slice(1), ["512345678", "501234567", "7654321"]);
  for (const row of read.rows) for (const c of row) assert.ok(!/E\+/i.test(c), c);
});

test("xlsx: template has Text-formatted tax ID / phone / zip columns", async () => {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await buildTemplateXlsx());
  const styles = await zip.file("xl/styles.xml")!.async("string");
  assert.match(styles, /numFmtId="49"/);
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  assert.match(sheet, /<c r="B2" s="1"/); // tax ID
  assert.match(sheet, /<c r="D2" s="1"/); // phone
  assert.match(sheet, /<c r="H2" s="1"/); // zip
  assert.match(sheet, /rightToLeft="1"/);
});

test("acceptance 1: template with 3 valid rows → 3 importable customers", async () => {
  const { split, mapping } = await load("template_valid.xlsx");
  assert.deepEqual(checkMapping(mapping), []);
  const { counts, results } = validate(split, mapping);
  assert.equal(counts.total, 3);
  assert.equal(counts.errors + counts.duplicates, 0);
  assert.equal(results[0].customer?.address, "הרצל 1, תל אביב 6100000");
  assert.equal(results[1].customer?.phone, "0522222222"); // mobile used when no phone
  assert.equal(results[1].customer?.notes, "איש קשר: רונית");
  assert.equal(results[2].customer?.address, "10 Downing St, London SW1A 2AA, United Kingdom");
  assert.equal(results[2].customer?.phone, "+442079460000");
});

test("template: blank template imports nothing, CSV has BOM and Hebrew headers", async () => {
  const bytes = await buildTemplateXlsx();
  const read = await readImportFile("xlsx", bytes);
  const split = splitHeader(read.rows, true);
  assert.deepEqual(split.headers, [...TEMPLATE_HEADERS]);
  const csv = buildTemplateCsv();
  assert.deepEqual([...csv.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.ok(csv.toString("utf8").includes("שם לקוח"));
});

// ---------------------------------------------------------------- mapping

test("acceptance 6: every Hebrew header from §6 auto-maps", () => {
  const headers = ["שם הלקוח", "ע.מ", 'דוא"ל', "טל", "פלאפון", "כתובת לחיוב", "יישוב", "מיקוד", "ארץ", "שם איש קשר", "הערה"];
  const m = suggestMapping(headers);
  assert.deepEqual(m, ["name", "taxId", "email", "phone", "mobile", "address", "city", "zip", "country", "contactPerson", "notes"]);
});

test("mapping: normalisation ignores case, punctuation and spaces", () => {
  assert.equal(normalizeHeader("  E-Mail  "), normalizeHeader("email"));
  assert.equal(matchHeader("Customer_Name"), "name");
  assert.equal(matchHeader("ח\"פ"), "taxId");
  assert.equal(matchHeader("‏מייל‏"), "email");
  assert.equal(matchHeader("favourite colour"), null);
});

test("mapping: one column per field, name required", () => {
  assert.deepEqual(suggestMapping(["name", "client"]), ["name", null]);
  assert.deepEqual(checkMapping([null, "email"]), [{ code: "missing_required", field: "name" }]);
  assert.deepEqual(checkMapping(["name", "email", "email"]), [{ code: "duplicate_field", field: "email" }]);
});

// ---------------------------------------------------------------- normalisation

test("normalise: phone, email, tax ID, invisible marks", () => {
  assert.equal(normalizePhone(" +972-50-123 4567 "), "+972501234567");
  assert.equal(normalizePhone("(03) 555-1234"), "035551234");
  assert.deepEqual(splitEmails(" A@X.com; b@y.com ,c@z.com"), ["a@x.com", "b@y.com", "c@z.com"]);
  assert.equal(normalizeTaxId(" 51-600 4322 "), "516004322");
  assert.equal(cleanCell("‫שלום‬ "), "שלום");
  assert.equal(cleanCell("'+972501234567"), "+972501234567"); // our own formula escape
});

test("checksum: Israeli ID", () => {
  assert.ok(isValidIsraeliId("000000018"));
  assert.ok(isValidIsraeliId("516004322"));
  assert.ok(!isValidIsraeliId("123456789"));
  assert.equal(checkTaxId("123456789"), "tax_id_checksum");
  assert.equal(checkTaxId("12345"), "tax_id_length");
  assert.equal(checkTaxId("GB123456789"), null);
  assert.equal(checkTaxId(""), null);
});

// ---------------------------------------------------------------- validation

test("validation: mixed errors file", async () => {
  const { split, mapping } = await load("mixed_errors.csv");
  const { counts, results } = validate(split, mapping);
  const byRow = new Map(results.map((r) => [r.rowNumber, r]));
  assert.equal(counts.total, 9); // row 10 is blank and skipped silently
  assert.equal(byRow.get(2)?.status, "error");
  assert.equal(byRow.get(2)?.messages[0].code, "missing_name");
  // acceptance 8: bad email → imported with empty email, warning
  assert.equal(byRow.get(3)?.status, "warning");
  assert.equal(byRow.get(3)?.customer?.email, null);
  assert.equal(byRow.get(3)?.messages[0].code, "invalid_email");
  // …but the original text is kept in notes, not lost.
  assert.equal(byRow.get(3)?.customer?.notes, "מייל לא תקין: not-an-email");
  assert.equal(byRow.get(4)?.messages[0].code, "tax_id_checksum");
  assert.equal(byRow.get(4)?.status, "warning");
  assert.equal(byRow.get(5)?.messages[0].code, "tax_id_length");
  assert.equal(byRow.get(6)?.status, "valid");
  for (const [row, by] of [[7, "tax_id"], [8, "email"], [9, "name"]] as const) {
    const r = byRow.get(row)!;
    assert.equal(r.status, "duplicate", `row ${row}`);
    assert.equal(r.inFileDuplicate, true);
    assert.deepEqual(r.messages.at(-1), { code: "duplicate_in_file", row: 6, by });
  }
  assert.equal(byRow.get(11)?.status, "error");
  assert.deepEqual(byRow.get(11)?.messages[0], { code: "too_long", field: "name" });
  assert.deepEqual(counts, { total: 9, valid: 1, warnings: 3, errors: 2, duplicates: 3 });
});

test("validation: several emails → first is primary, rest in notes", () => {
  const { results } = validateRows(
    [["Multi", "a@x.com; b@y.com"]],
    ["name", "email"],
    { locale: "en", firstRowNumber: 2 },
    [],
  );
  assert.equal(results[0].customer?.email, "a@x.com");
  assert.equal(results[0].customer?.notes, "Other emails: b@y.com");
});

test("dedupe: existing customers, priority tax ID → email → name", () => {
  const existing: ExistingCustomer[] = [
    { id: "c-tax", name: "Tax Co", email: "tax@x.com", taxId: "516-004-322" },
    { id: "c-mail", name: "Mail Co", email: "mail@x.com", taxId: null },
    { id: "c-name", name: "Name Co", email: null, taxId: null },
  ];
  const { results } = validateRows(
    [
      ["Different Name", "other@x.com", "516004322"], // tax ID match
      ["Other", "MAIL@x.com", ""],
      ["  name   co ", "", ""],
      ["Brand New", "new@x.com", ""],
    ],
    ["name", "email", "taxId"],
    { locale: "en", firstRowNumber: 2 },
    existing,
  );
  assert.equal(results[0].existingId, "c-tax");
  assert.equal(results[1].existingId, "c-mail");
  assert.equal(results[2].existingId, "c-name");
  assert.equal(results[3].status, "valid");
});

test("acceptance 13: dedupe index only knows the rows it is given", () => {
  // The index is built per account; another account's customer with the
  // same tax ID is simply not in it.
  const a = new DedupeIndex<string>();
  a.add("a1", { name: "Shared", email: "s@x.com", taxId: "000000018" });
  const b = new DedupeIndex<string>();
  assert.equal(b.find({ name: "Shared", email: "s@x.com", taxId: "000000018" }), null);
  assert.equal(a.find({ name: "x", email: null, taxId: "000000018" })?.id, "a1");
});

// ---------------------------------------------------------------- limits

test("acceptance 12: 5,000 rows accepted, 5,001 rejected; size limit", async () => {
  const ok = splitHeader((await readImportFile("csv", largeCsv(5000))).rows, true);
  assert.equal(assertRowLimit(ok.data), 5000);
  const over = splitHeader((await readImportFile("csv", largeCsv(5001))).rows, true);
  assert.throws(() => assertRowLimit(over.data), (e: unknown) => e instanceof ImportFileError && e.code === "too_many_rows");
  const big = new Uint8Array(5 * 1024 * 1024 + 1);
  await assert.rejects(readImportFile("csv", big), (e: unknown) => e instanceof ImportFileError && e.code === "too_large");
});

test("validation: 5,000 rows validate quickly", async () => {
  const split = splitHeader((await readImportFile("csv", largeCsv(5000))).rows, true);
  const t0 = performance.now();
  const { counts } = validate(split, suggestMapping(split.headers));
  assert.equal(counts.valid, 5000);
  assert.ok(performance.now() - t0 < 2000);
});

test("file type: .xls and unknown extensions are rejected", () => {
  assert.throws(() => detectKind("a.xls", new Uint8Array([0xd0, 0xcf])), ImportFileError);
  assert.throws(() => detectKind("a.pdf", new Uint8Array([1])), ImportFileError);
  assert.throws(() => detectKind("a.xlsx", new Uint8Array([1, 2, 3, 4])), ImportFileError);
});

// ---------------------------------------------------------------- failed rows / injection

test("acceptance 14: failed-rows CSV escapes formulas", async () => {
  assert.equal(escapeFormula("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(escapeFormula("+1+1"), "'+1+1");
  assert.equal(escapeFormula("+1"), "+1"); // a plain number can't be a formula
  assert.equal(escapeFormula("-1"), "-1");
  assert.equal(escapeFormula("-1+1"), "'-1+1");
  assert.equal(escapeFormula("@x"), "'@x");
  assert.equal(escapeFormula("\tx"), "'\tx");
  assert.equal(escapeFormula("safe"), "safe");

  const { split, mapping } = await load("csv_injection.csv");
  const { results } = validate(split, mapping);
  const failed = results.filter((r) => r.status === "error");
  assert.equal(failed.length, 1);
  const csv = failedRowsCsv(split.headers, failed.map((r) => ({ raw: r.raw, error: "missing name" })));
  const text = csv.toString("utf8").replace(/^﻿/, "");
  assert.ok(text.includes(`"'=HYPERLINK(""http://evil.example"",""click"")"`), text);
  assert.ok(text.includes("'+cmd"));
  assert.ok(text.split("\r\n")[0].endsWith(",error"));
  // and it round-trips: re-uploading the fixed file reads the original value
  const reread = parseCsv(text, ",");
  assert.equal(cleanCell(reread[1][1]), '=HYPERLINK("http://evil.example","click")');
});

test("csv writer: BOM + quoting", () => {
  const out = toCsvWithBom([["a,b", 'q"q', "x\ny"]]).toString("utf8");
  assert.equal(out, '﻿"a,b","q""q","x\ny"\r\n');
});

// ---------------------------------------------------------------- hardening

test("file type: a CSV starting with \"PK\" is not mistaken for a ZIP", async () => {
  const bytes = new TextEncoder().encode("PKF Israel,pkf@example.com\nOther,o@example.com\n");
  assert.equal(detectKind("customers.csv", bytes), "csv");
  const { rows } = await readImportFile("csv", bytes);
  assert.equal(rows[0][0], "PKF Israel");
  // A real ZIP renamed to .csv is still refused.
  assert.throws(
    () => detectKind("x.csv", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0])),
    (e: unknown) => e instanceof ImportFileError && e.code === "invalid_file",
  );
});

async function zipOf(files: Record<string, string>): Promise<Uint8Array> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const [path, text] of Object.entries(files)) zip.file(path, text);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

test("xlsx: namespace-prefixed SpreadsheetML (OpenXML SDK style) reads", async () => {
  const ns = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const r = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const bytes = await zipOf({
    "xl/workbook.xml": `<?xml version="1.0"?><x:workbook ${ns} ${r}><x:sheets><x:sheet name="Clients" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="x"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><x:worksheet ${ns}><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>Name</x:t></x:is></x:c></x:row><x:row r="2"><x:c r="A2" t="inlineStr"><x:is><x:t>Acme</x:t></x:is></x:c><x:c r="B2"><x:v>42</x:v></x:c></x:row></x:sheetData></x:worksheet>`,
  });
  const res = await readImportFile("xlsx", bytes);
  assert.deepEqual(res.sheetNames, ["Clients"]);
  assert.deepEqual(res.rows, [["Name"], ["Acme", "42"]]);
});

test("xlsx: a part that inflates past the budget is refused (zip bomb)", async () => {
  // ~100 MB of one repeated character deflates to a few hundred KB.
  const huge = `<worksheet><sheetData>${"a".repeat(100 * 1024 * 1024)}</sheetData></worksheet>`;
  const bytes = await zipOf({
    "xl/workbook.xml": `<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": huge,
  });
  assert.ok(bytes.length < 5 * 1024 * 1024);
  await assert.rejects(
    readImportFile("xlsx", bytes),
    (e: unknown) => e instanceof ImportFileError && e.code === "too_large",
  );
});

test("validation: a later valid email becomes primary, the bad one goes to notes", () => {
  const { results } = validateRows(
    [["Dana", "Dana <dana@x.co>"]],
    ["name", "email"],
    { locale: "en", firstRowNumber: 2 },
    [],
  );
  assert.equal(results[0].customer?.email, "dana@x.co");
  assert.equal(results[0].customer?.notes, "Invalid email: dana");
  assert.equal(results[0].status, "warning");
});

test("xlsx: a shared string of 200k runs reads in linear time", async () => {
  const runs = "<r><t>a</t></r>".repeat(200_000);
  const bytes = await zipOf({
    "xl/workbook.xml": `<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst><si>${runs}</si></sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
  });
  const t0 = performance.now();
  const res = await readImportFile("xlsx", bytes);
  assert.ok(performance.now() - t0 < 2000, `took ${performance.now() - t0} ms`);
  assert.equal(res.rows[0][0].length, 32_767); // capped at Excel's cell limit
});

test("xlsx: number formats classify in linear time and as before", () => {
  const t0 = performance.now();
  for (let i = 0; i < 5000; i++) classifyFormat("[".repeat(250));
  classifyFormat('"'.repeat(250));
  assert.ok(performance.now() - t0 < 1000, `took ${performance.now() - t0} ms`);
  assert.equal(classifyFormat("[".repeat(10_000)).kind, "number"); // over 255 chars: ignored
  assert.equal(classifyFormat("dd/mm/yyyy").kind, "date");
  assert.equal(classifyFormat('[$-409]d-mmm-yy;@').kind, "date");
  assert.equal(classifyFormat('"Day" 0').kind, "number");
  assert.equal(classifyFormat("#,##0.00").kind, "number");
  assert.equal(classifyFormat("[Red]0.00").kind, "number");
  assert.deepEqual(classifyFormat("000000000"), { kind: "zeroPad", width: 9 });
});

test("csv: a row wider than 500 columns is refused", async () => {
  const wide = new TextEncoder().encode(`name${",".repeat(600)}\nAcme\n`);
  await assert.rejects(
    readImportFile("csv", wide),
    (e: unknown) => e instanceof ImportFileError && e.code === "too_many_columns",
  );
  const ok = new TextEncoder().encode(`name${",x".repeat(499)}\nAcme\n`);
  assert.equal((await readImportFile("csv", ok)).rows[0].length, 500);
});

test("csv writer: cells with ; or tab are quoted (semicolon-locale Excel)", () => {
  const out = toCsvWithBom([["x;=HYPERLINK(\"http://e\")", "a\tb"]]).toString("utf8").slice(1);
  assert.equal(out, '"x;=HYPERLINK(""http://e"")","a\tb"\r\n');
});

test("spreadsheet safety: formulas neutralised, plain numbers left alone", async () => {
  const { csvCell } = await import("../../spreadsheet-safety.ts");
  for (const evil of ['=HYPERLINK("http://e","x")', "+cmd|' /C calc'!A1", "-2+3", "@SUM(A1)", "\t=1", "+972-50-1234567"]) {
    assert.ok(csvCell(evil).replace(/^"/, "").startsWith("'"), evil);
  }
  for (const n of ["-120.50", "+3", "-1.5e3", "42", 7, -7]) assert.equal(csvCell(n), String(n));
  assert.equal(csvCell("-1,234.5"), '"-1,234.5"'); // quoted for the comma, not escaped
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell(null), "");
});
