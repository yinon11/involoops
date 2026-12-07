/**
 * Fixture builders shared by the unit tests, the verify harness and
 * scripts/generate-customer-import-fixtures.mts. All data is fictional.
 */

export function plainCsv(rows: string[][], delimiter = ","): string {
  return (
    rows
      .map((r) => r.map((c) => (/[",;\t\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(delimiter))
      .join("\r\n") + "\r\n"
  );
}

/** A header plus `n` valid customer rows (name, email, phone). */
export function largeCsv(n: number): Buffer {
  const rows = [["שם לקוח", "אימייל", "טלפון"]];
  for (let i = 1; i <= n; i++) rows.push([`לקוח ${i}`, `c${i}@example.com`, `050${String(i).padStart(7, "0")}`]);
  return Buffer.from(plainCsv(rows), "utf8");
}
