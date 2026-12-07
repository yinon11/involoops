/**
 * CSV / formula injection guard for every CSV this app writes.
 *
 * A cell that starts with = + - @ (or tab / CR) is run as a formula when
 * the file is opened in Excel, LibreOffice or Google Sheets, so a customer
 * name like `=HYPERLINK("http://evil","Click")` or `=cmd|' /C calc'!A1`
 * — typed into the app, imported from a file, or received through the
 * API — becomes live in whoever opens the export. Such cells get a leading
 * `'`, which spreadsheets treat as "this is text".
 *
 * Plain numbers ("-120.50", "+3") are left alone: they can't be formulas,
 * and escaping them would turn numeric columns (refunds, credit notes)
 * into text.
 *
 * XLSX written with SheetJS (`json_to_sheet`, `aoa_to_sheet`) doesn't need
 * this: strings are stored as plain values with no `<f>` formula, so Excel
 * shows them as text.
 *
 * Pure module, safe on the client and the server.
 */

const FORMULA_TRIGGERS = new Set(["=", "+", "-", "@", "\t", "\r"]);
const PLAIN_NUMBER = /^[+-]?(\d+([.,]\d+)*|[.,]\d+)([eE][+-]?\d+)?$/;

export function escapeFormula(value: string): string {
  if (value.length === 0 || !FORMULA_TRIGGERS.has(value[0])) return value;
  if (PLAIN_NUMBER.test(value)) return value;
  return `'${value}`;
}

/**
 * One CSV field: formula-escaped, then quoted when it holds a quote,
 * comma, semicolon, tab or newline. `;` and tab matter because Excel in a
 * semicolon-separator locale (most of Europe) splits an unquoted
 * `x;=HYPERLINK(...)` into a second cell whose `=` was never escaped.
 */
export function csvCell(value: unknown): string {
  const s = escapeFormula(String(value ?? ""));
  return /[",;\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
